/**
 * Joins what was read on all sheets into records: a mark on a plan gets its bars from the schedule,
 * a storey gets its height from the printed levels. By code, so the same drawings always give the
 * same records. Anything that cannot be joined becomes an Open record, never a guess.
 */

import type { ReadBar, ReadBeam, ReadNotes, ReadSchedule, ReadView, ScheduleRow, SheetFacts } from "./facts";
import { linkPerimeter } from "./calculator";
import type { BarRecord, BarRole, ConcreteVolume, Measure, RecordStatus, SteelElement } from "./records";
import { DEFAULT_SETTINGS, type RuleId, type SteelSettings } from "./rulebook";

export interface Assembled {
  records: BarRecord[];
  volumes: ConcreteVolume[];
  /** what could not be read or joined, in plain words */
  unread: { where: string; what: string; reason: string }[];
  /** things worth knowing that do not change the records */
  remarks: string[];
}

const SIDE_DEFAULT = { count: 2, dia: 10, spacing: 300, over_depth_mm: 600 };
const FOUR_BRANCHES_FROM = 400;

/** "FIRST FLOOR FRAMING PLAN" -> "First floor" */
export const floorName = (title: string): string => {
  const t = title
    .replace(/\b(STRUCTURAL|FRAMING|REINFORCEMENT|LAYOUT|PLAN|PLANS|SLAB)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : title || "-";
};

const mostCommon = (values: number[]): number | null => {
  const n = new Map<number, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
};

export const assembleRecords = (sheets: SheetFacts[], settingsIn: Partial<SteelSettings> = {}): Assembled => {
  const settings: SteelSettings = { ...DEFAULT_SETTINGS, ...settingsIn };
  const records: BarRecord[] = [];
  const volumes: ConcreteVolume[] = [];
  const unread: Assembled["unread"] = [];
  const remarks: string[] = [];
  /** elements with a member of unknown volume: no kg/m³ for them, it would be too high */
  const noVolume = new Set<SteelElement>();

  // ---- schedules and notes of the whole set -------------------------------------------------
  const schedules: Record<ReadSchedule["kind"], Map<string, ScheduleRow>> = {
    beam: new Map(), tie_beam: new Map(), slab: new Map(), column: new Map(), footing: new Map(),
  };
  const notes: ReadNotes = {};
  const shapes = new Map<string, ReadBar[]>();
  for (const s of sheets) {
    Object.assign(notes, s.rebar.notes);
    for (const c of s.rebar.shape_codes) shapes.set(c.shape, c.links);
    for (const sch of s.rebar.schedules)
      for (const row of sch.rows) {
        const known = schedules[sch.kind].get(row.mark);
        if (known && JSON.stringify({ ...known, unread: 0 }) !== JSON.stringify({ ...row, unread: 0 }))
          unread.push({ where: s.sheet, what: `${row.mark} in "${sch.title || sch.kind}"`, reason: "two schedules give this mark different bars; the first is used" });
        if (!known) schedules[sch.kind].set(row.mark, row);
        for (const u of row.unread) unread.push({ where: s.sheet, what: `${row.mark} in "${sch.title || sch.kind}"`, reason: `cell not understood: ${u}` });
      }
  }

  for (const s of sheets)
    for (const v of s.rebar.views) readView(s, v);
  columns();
  return { records, volumes: volumes.filter((v) => !noVolume.has(v.element)), unread, remarks };

  // ---- one plan -----------------------------------------------------------------------------
  function readView(s: SheetFacts, v: ReadView) {
    const floor = floorName(v.title);
    const where = `${s.sheet}, ${floor}`;
    let n = 0;
    const add = (r: Omit<BarRecord, "id" | "sheet" | "floor" | "page" | "times"> & { times?: number }) =>
      records.push({ times: 1, ...r, id: `${s.sheet}-${s.page}-${v.view_id}-${String(++n).padStart(3, "0")}`, sheet: s.sheet, floor, page: s.page });
    const openRecord = (rule: RuleId, element: SteelElement, role: BarRole, reason: string, x: Partial<BarRecord> = {}) =>
      add({ rule, element, role, mark: "", dia_mm: 0, measure: null, evidence: "", ...x, status: "open", reason });

    for (const u of v.unread) unread.push({ where, ...u });
    if (v.scale?.differs)
      remarks.push(`${where}: the sheet says 1:${v.scale.stated}, but ${v.scale.agreeing} written dimensions show it is printed at 1:${v.scale.ratio}. The measured scale is used.`);

    // mesh
    const kinds = new Map(v.mesh.map((m) => [JSON.stringify([m.top, m.bottom]), m]));
    if (v.mesh.length && !v.slab) {
      for (const m of kinds.values())
        for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const)
          if (layer) openRecord("MESH", "slab", role, "the slab area could not be measured", { dia_mm: layer.dia, evidence: meshText(layer, role), at: m.bbox });
    } else if (kinds.size === 1 && v.slab) {
      const m = [...kinds.values()][0];
      for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const) {
        if (!layer) openRecord("MESH", "slab", role, `the mesh note gives no ${role} layer`, { at: m.bbox });
        else
          add({
            rule: "MESH", element: "slab", role, mark: "", dia_mm: layer.dia, status: "estimated",
            reason: "area measured on the drawing", evidence: `${meshText(layer, role)} (${v.mesh.length} notes)`, at: m.bbox,
            measure: { kind: "area", area_m2: v.slab.mesh_m2, spacing_mm: layer.spacing, directions: 2 },
          });
      }
    } else if (kinds.size > 1) {
      for (const m of kinds.values())
        for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const)
          if (layer) openRecord("MESH", "slab", role, "the plan has different meshes and their areas are not linked yet", { dia_mm: layer.dia, evidence: meshText(layer, role), at: m.bbox });
    }

    // slab panels with a mark
    for (const p of v.slab?.panels ?? []) {
      const row = schedules.slab.get(p.mark);
      if (!row?.bottom?.length) {
        openRecord("MESH", "slab", "bottom", "no schedule row with bars for this mark", { mark: p.mark, at: p.bbox });
        continue;
      }
      for (const b of row.bottom) {
        if (!b.spacing) openRecord("MESH", "slab", "bottom", "the schedule gives no spacing", { mark: p.mark, dia_mm: b.dia, evidence: b.text, at: p.bbox });
        else
          add({
            rule: "MESH", element: "slab", role: "bottom", mark: p.mark, dia_mm: b.dia, status: "estimated",
            reason: "area measured on the drawing; taken both ways", evidence: `${p.mark}: ${b.text}`, at: p.bbox,
            measure: { kind: "area", area_m2: p.area_m2, spacing_mm: b.spacing, directions: 2 },
          });
      }
      for (const b of row.top ?? [])
        openRecord("MESH", "slab", "special_top", "the length of slab top bars (C1) is not given", { mark: p.mark, dia_mm: b.dia, evidence: `${p.mark} top: ${b.text}`, at: p.bbox });
    }

    // additional bars
    for (const b of v.sets) {
      const base = { rule: "ADD-SET" as const, element: (b.stair ? "stair" : "slab") as SteelElement, role: "additional" as const, mark: "", dia_mm: b.dia, at: b.bbox };
      if (!b.length_mm || !b.width_mm) {
        const isStarter = !v.mesh.length && !v.slab;
        openRecord("ADD-SET", isStarter ? "stair" : base.element, "additional",
          b.stair ? "stair bars: length and width are not printed on the plan"
            : b.own_area_m2 ? `this part of the slab (${f2(b.own_area_m2)} m²) has its own bars and their direction is not printed; the general mesh is not counted here`
            : isStarter ? "starter bars: length and width are not printed"
              : !b.length_mm ? "no length (L) printed beside the bar" : "no width found for this bar",
          { ...base, element: isStarter ? "stair" : base.element, evidence: b.text });
        continue;
      }
      add({
        ...base, status: "read", times: b.both_faces ? 2 : 1,
        reason: b.width_from === "text" ? "width read from the text; its arrow could not be checked" : b.width_from === "arrow" ? "width found by its arrow" : "",
        evidence: `${b.text}, L = ${b.length_mm}, width ${b.width_mm}`,
        measure: { kind: "spread", width_mm: b.width_mm, spacing_mm: b.spacing, length_mm: b.length_mm },
      });
    }
    for (const b of v.counted) {
      const base = { rule: "ADD-COUNT" as const, element: "slab" as const, role: "additional" as const, mark: "", dia_mm: b.dia, evidence: b.text, at: b.bbox };
      if (!b.length_mm) openRecord("ADD-COUNT", "slab", "additional", "the drawn bar could not be found", base);
      else add({ ...base, status: "estimated", reason: "length measured on the drawn bar", measure: { kind: "count", count: b.count * b.faces, length_m: b.length_mm / 1000 } });
    }

    // beams and tie beams
    for (const b of v.beams) if (!b.same_as) beam(b);

    // footings
    const footings = countMarks(v.marks.footing.map((m) => m.mark));
    for (const [mark, times] of footings) {
      const row = schedules.footing.get(mark);
      const at = v.marks.footing.find((m) => m.mark === mark)?.bbox;
      const [l, w, d] = row?.rc_mm ?? [];
      if (!row || !l || !w) {
        openRecord("FOOTING", "footing", "bottom", row ? "the schedule gives no size" : "no schedule row for this mark", { mark, times, at });
        noVolume.add("footing");
        continue;
      }
      volumes.push({ element: "footing", floor, m3: (l * w * (d ?? 0) * times) / 1e9 });
      for (const role of ["bottom", "top"] as const) {
        const bars = row[role] ?? [];
        // first bar note runs along the length, second along the width; a single note is both ways
        const two = bars.length === 1 ? [bars[0], bars[0]] : bars.slice(0, 2);
        two.forEach((bar, i) => {
          const [length_mm, width_mm] = i === 0 ? [l, w] : [w, l];
          if (!bar.spacing) openRecord("FOOTING", "footing", role, "the schedule gives no spacing", { mark, times, dia_mm: bar.dia, evidence: bar.text, at });
          else
            add({
              rule: "FOOTING", element: "footing", role, mark, times, dia_mm: bar.dia, status: "read", reason: "", at,
              evidence: `${mark}: ${l}×${w}×${d ?? "?"}, ${bar.text}`,
              measure: { kind: "spread", width_mm, spacing_mm: bar.spacing, length_mm },
            });
        });
      }
    }

    function beam(b: ReadBeam): void {
      const tie = b.tie;
      const element: SteelElement = tie ? "tie_beam" : "beam";
      const row = (tie ? schedules.tie_beam : schedules.beam).get(b.mark);
      const base = { element, mark: b.mark, at: b.bbox };
      const rule = (r: RuleId): RuleId => (tie ? "TIE-BEAM" : r);
      if (!row) {
        openRecord(rule("BEAM-BOTTOM"), element, "bottom", "no schedule row for this mark", { ...base, evidence: b.text });
        return;
      }
      const mm = settings.beamLength === "centre" ? b.length_centre_mm : b.length_clear_mm;
      if (!mm) {
        openRecord(rule("BEAM-BOTTOM"), element, "bottom", "the span could not be measured", { ...base, evidence: b.text });
        return;
      }
      const L = mm / 1000;
      const width = b.b_mm ?? row.b_mm ?? null;
      const depth = b.h_mm ?? row.h_mm ?? null;
      const span = `${b.text}, ${f2(L)} m`;
      const measured = "length measured on the drawing";
      if (width && depth && b.length_clear_mm && !b.stepped) volumes.push({ element, floor, m3: (width * depth * b.length_clear_mm) / 1e9 });
      else noVolume.add(element);

      const along = (r: RuleId, role: BarRole, bar: ReadBar, length_m: number, status: RecordStatus = "estimated", reason = measured): void => {
        if (!bar.count) openRecord(rule(r), element, role, "the schedule gives no number of bars", { ...base, dia_mm: bar.dia, evidence: `${span}: ${bar.text}` });
        else add({ ...base, rule: rule(r), role, dia_mm: bar.dia, status, reason, evidence: `${span}: ${bar.text}`, measure: { kind: "count", count: bar.count, length_m } });
      };
      for (const bar of row.bottom ?? []) along("BEAM-BOTTOM", "bottom", bar, L);
      const longTop = L + 2 * settings.topExtension_m;
      for (const bar of row.top ?? []) tie ? along("BEAM-TOP", "top", bar, L) : along("BEAM-TOP", "special_top", bar, longTop);
      const internal = !!b.continues?.[0] && !!b.continues?.[1];
      if (!internal) for (const bar of row.top_external ?? []) along("BEAM-TOP", "special_top", bar, longTop, "estimated", "external span; length measured on the drawing");
      if (row.hangers?.length) for (const bar of row.hangers) along("BEAM-HANGER", "hanger", bar, L);
      else if (!tie) {
        const { count, dia_mm } = settings.hangerDefault;
        along("BEAM-HANGER", "hanger", { dia: dia_mm, count, grade: "T", spacing: null, text: `${count}T${dia_mm} (default)` }, L, "estimated", `the schedule gives no hangers: ${count}T${dia_mm} is used`);
      }
      if (row.common?.length && b.continues?.some(Boolean))
        openRecord("BEAM-TOP", element, "special_top", "the length of common top bars (C5) is not given",
          { ...base, dia_mm: row.common[0].dia, evidence: `${b.mark}, ${row.common_between ?? ""}: ${row.common.map((x) => x.text).join(", ")}` });

      // stirrups
      const ends = row.links_ends ?? [];
      const middle = row.links_middle ?? [];
      const zones: [ReadBar, number, string][] =
        row.links?.length ? row.links.map((x) => [x, 1, ""])
          : ends.length && middle.length && (ends[0].spacing !== middle[0].spacing || ends[0].dia !== middle[0].dia)
            ? [[ends[0], settings.closeZoneShare, "F1"], [middle[0], 1 - settings.closeZoneShare, "G1"]]
            : (ends.length ? ends : middle).slice(0, 1).map((x) => [x, 1, ""]);
      if (!zones.length) openRecord(rule("BEAM-LINK"), element, "link", "the schedule gives no stirrups", { ...base, evidence: span });
      for (const [bar, share, zone] of zones) {
        if (share <= 0) continue;
        const ev = { ...base, dia_mm: bar.dia, evidence: `${span}: ${zone ? `${zone} ` : ""}${bar.text}` };
        if (b.stepped) openRecord(rule("BEAM-LINK"), element, "link", "stepped section (like 120/250): the stirrup shape is not known", ev);
        else if (!width || !depth || !bar.spacing) openRecord(rule("BEAM-LINK"), element, "link", "section or spacing is missing", ev);
        else {
          const branches = width >= (notes.four_branches?.from_width_mm ?? FOUR_BRANCHES_FROM) ? 2 : 1;
          add({
            ...ev, rule: rule("BEAM-LINK"), role: "link", times: branches * (bar.count ?? 1), status: "estimated",
            reason: zone ? `${measured}; ${zone} zone taken as ${Math.round(share * 100)}% of the span` : measured,
            measure: { kind: "links", perimeter_m: linkPerimeter(width, depth, settings), run_m: L * share, spacing_mm: bar.spacing },
          });
        }
      }
      for (const bar of row.links_inner ?? []) openRecord(rule("BEAM-LINK"), element, "link", "inner stirrups: their size is not given", { ...base, dia_mm: bar.dia, evidence: `${span}: ${bar.text}` });

      // side bars
      for (const bar of row.side ?? []) along("BEAM-SIDE", "side", bar, L);
      if (!tie && !row.side?.length && depth) {
        const r = notes.side_bars ?? SIDE_DEFAULT;
        const slabs = [...new Set(v.thickness.map((t) => t.mm))];
        const below = (slabs.length ? slabs : [0]).map((t) => depth - t);
        const needed = below.map((x) => x > r.over_depth_mm);
        const ev = { ...base, dia_mm: r.dia, evidence: `${span}: ${r.count}T${r.dia} every ${r.spacing} mm when deeper than ${r.over_depth_mm} below the slab` };
        if (b.stepped && needed.some(Boolean)) openRecord("BEAM-SIDE", element, "side", "stepped section: the notes give it its own side bars and closed stirrups", ev);
        else if (needed.some(Boolean) && !needed.every(Boolean)) openRecord("BEAM-SIDE", element, "side", "depends on which slab thickness is beside the beam", ev);
        else if (needed[0]) {
          const rows = new Set(below.map((x) => Math.ceil(x / r.spacing - 1e-9) - 1));
          if (rows.size > 1) openRecord("BEAM-SIDE", element, "side", "depends on which slab thickness is beside the beam", ev);
          else add({ ...ev, rule: "BEAM-SIDE", role: "side", status: "estimated", reason: measured, measure: { kind: "count", count: r.count * [...rows][0], length_m: L } });
        }
      }
    }
  }

  // ---- columns: marks on one plan, bars and storeys from the schedule, heights from the levels --
  function columns() {
    const views = sheets.flatMap((s) => s.rebar.views.map((v) => ({ s, v })));
    const plan = views.filter((x) => x.v.marks.column.length).sort((a, b) => b.v.marks.column.length - a.v.marks.column.length)[0];
    if (!plan) return;
    const levels = views.map(({ v }) => ({ name: floorName(v.title).toUpperCase(), level: mostCommon(v.levels) })).filter((x) => x.level !== null);
    const foundation = mostCommon([...schedules.tie_beam.values()].flatMap((r) => (r.toc === undefined ? [] : [r.toc])));
    const levelOf = (name: string): { level: number; from: string } | null => {
      const hit = levels.find((x) => x.name.includes(name) || name.includes(x.name));
      if (hit) return { level: hit.level as number, from: `${hit.level}` };
      return /FOUND|FOOTING/.test(name) && foundation !== null ? { level: foundation, from: `${foundation} (top of the tie beams)` } : null;
    };
    let n = 0;
    const { s, v } = plan;
    for (const [mark, times] of countMarks(v.marks.column.map((m) => m.mark))) {
      const row = schedules.column.get(mark);
      const common = { sheet: s.sheet, page: s.page, element: "column" as const, mark, times, at: v.marks.column.find((m) => m.mark === mark)?.bbox };
      const id = () => `${s.sheet}-${s.page}-${v.view_id}-C${String(++n).padStart(3, "0")}`;
      const push = (rule: RuleId, role: BarRole, floor: string, dia_mm: number, evidence: string, measure: Measure | null, status: RecordStatus, reason: string) =>
        records.push({ ...common, id: id(), rule, role, floor, dia_mm, evidence, measure, status, reason });
      if (!row?.storeys?.length) {
        push("COLUMN-BAR", "vertical", floorName(v.title), 0, mark, null, "open", "no schedule row for this mark");
        continue;
      }
      for (const st of row.storeys) {
        const m = st.span.replace(/\s+/g, " ").match(/FROM (.+?) TO (.+)/);
        const [lo, hi] = m ? [levelOf(m[1].trim()), levelOf(m[2].trim())] : [null, null];
        const floor = m ? floorName(`${m[1]} to ${m[2]}`) : st.span;
        const height = lo && hi ? hi.level - lo.level : 0;
        const size = `${mark} ${st.b_mm ?? "?"}×${st.h_mm ?? "?"}`;
        const ok = height > 0;
        const why = ok ? `height ${f2(height)} m from the levels ${lo?.from} and ${hi?.from}` : "the levels of this storey were not found";
        if (ok && st.b_mm && st.h_mm) volumes.push({ element: "column", floor, m3: (st.b_mm * st.h_mm * height * times) / 1e6 });
        else noVolume.add("column");
        for (const b of st.bars)
          push("COLUMN-BAR", "vertical", floor, b.dia, `${size}: ${b.text}`, ok && b.count ? { kind: "count", count: b.count, length_m: height } : null, ok && b.count ? "estimated" : "open", ok && !b.count ? "the schedule gives no number of bars" : why);
        const links = st.shape ? shapes.get(st.shape) : undefined;
        if (!links?.length || !st.b_mm || !st.h_mm) {
          push("COLUMN-LINK", "link", floor, 0, size, null, "open", "the links of this shape code were not found");
          continue;
        }
        for (const l of links) {
          const measure: Measure | null = ok && l.spacing ? { kind: "links", perimeter_m: linkPerimeter(st.b_mm, st.h_mm, settings), run_m: height, spacing_mm: l.spacing } : null;
          push("COLUMN-LINK", "link", floor, l.dia, `${size}, shape ${st.shape}: ${l.text}, outer link`, measure, measure ? "estimated" : "open", why);
          if ((l.count ?? 1) > 1)
            push("COLUMN-LINK", "link", floor, l.dia, `${size}, shape ${st.shape}: ${l.text}, inner link`, null, "open", "the size of the inner column link is not given");
        }
      }
    }
  }
};

const countMarks = (marks: string[]): [string, number][] => {
  const n = new Map<string, number>();
  for (const m of marks) n.set(m, (n.get(m) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }));
};
const f2 = (v: number) => v.toFixed(2);
const meshText = (l: { dia: number; grade: string; spacing: number }, role: string) => `${l.grade}${l.dia}-${l.spacing} ${role}`;
