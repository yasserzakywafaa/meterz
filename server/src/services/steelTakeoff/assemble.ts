/**
 * Joins what was read on all sheets into records: a mark on a plan gets its bars from the schedule,
 * a storey gets its height from the printed levels. By code, so the same drawings always give the
 * same records. Anything that cannot be joined becomes an Open record, never a guess.
 */

import type { ReadBar, ReadBeam, ReadMark, ReadNotes, ReadSchedule, ReadStorey, ReadView, ScheduleRow, SheetFacts } from "./facts";
import { linkPerimeter } from "./calculator";
import type { BarRecord, BarRole, ConcreteMember, ConcreteVolume, Measure, RecordStatus, SteelElement } from "./records";
import { DEFAULT_SETTINGS, RULES, ruleOf, type RuleId, type SteelRule, type SteelSettings } from "./rulebook";

export interface Assembled {
  records: BarRecord[];
  volumes: ConcreteVolume[];
  /** concrete of the same members; where more than a tenth of an element is unknown on a plan, it is left out there */
  concrete: ConcreteMember[];
  /** elements left out of `concrete`, and why */
  concreteGaps: ConcreteGap[];
  /** a few members of an element that is in `concrete`: they are not in its figure */
  concreteMissing: { element: SteelElement; count: number; of: number; reason: string }[];
  /** plans that are the same as one on another sheet, counted there */
  repeated: { sheet: string; page: number; view: string }[];
  /** what could not be read or joined, in plain words */
  unread: { where: string; what: string; reason: string }[];
  /** things worth knowing that do not change the records */
  remarks: string[];
}

/** The rulebook's side bars, in the form the drawing's own note is read in. */
export const defaultSideBars = ({ sideBars: s }: Readonly<SteelSettings>) => ({ count: s.count, dia: s.dia_mm, spacing: s.spacing_mm, over_depth_mm: s.over_depth_mm });

/** "FIRST FLOOR FRAMING PLAN" -> "First floor" */
export const floorName = (title: string): string => {
  const t = title
    .replace(/^\s*\d{1,2}\s*-\s*/, "")
    .replace(/\b(GENERAL ARRANGEMENT|STRUCTURAL|FRAMING|REINFORCEMENT|LAYOUT|OVERALL|PLAN|PLANS|SLAB)\b/gi, " ")
    .replace(/\(\s*(DETAILS?)?\s*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : title || "-";
};

const ORDINALS = ["FIRST", "SECOND", "THIRD", "FOURTH", "FIFTH", "SIXTH", "SEVENTH", "EIGHTH", "NINTH", "TENTH"];
const ONE_FLOOR = `(?:GROUND|BASEMENT|MEZZANINE|ROOF|${ORDINALS.join("|")}|\\d{1,2}(?:ST|ND|RD|TH))(?:\\s+(?:FLOOR|LEVEL))?`;
const FLOOR_LIST = new RegExp(`\\b${ONE_FLOOR}(?:(?:\\s*,\\s*(?:AND\\s+|&\\s*)?|\\s*&\\s*|\\s+AND\\s+)${ONE_FLOOR}\\b)+`, "i");

/** How many floors a title lists by name: "Ground, 1st, 2nd, 3rd and roof" are five. 1 when it names one or none; "typical" or "2 to 5" are not a list. */
export const floorsNamed = (title: string): number => {
  const list = title.replace(/\s+/g, " ").match(FLOOR_LIST)?.[0].toUpperCase();
  if (!list) return 1;
  const names = list.split(/,|&|\bAND\b/).map((n) => n.replace(/\b(FLOOR|LEVEL)\b/g, "").trim()).filter(Boolean);
  return new Set(names.map((n) => (ORDINALS.includes(n) ? String(ORDINALS.indexOf(n) + 1) : n.replace(/^(\d+)\D+$/, "$1")))).size;
};

/** The floors a plan stands for: as the sheet says them, else as its title lists them. */
export const floorsOf = (v: Pick<ReadView, "title" | "repeat">): number => (v.repeat && v.repeat > 1 ? Math.round(v.repeat) : floorsNamed(v.title));

const FLOOR_WORD = /\b(GROUND|BASEMENT|FIRST|SECOND|THIRD|FOURTH|FIFTH|ROOF|FLOORS?|LEVELS?|STORE?Y|TYPICAL|FOUNDATION|\d+(ST|ND|RD|TH))\b/i;

/**
 * One floor drawn twice: the beams on its formwork plan, and again under the slab bars on a plan that names no
 * floor ("REINFORCEMENT DETAIL PLAN"). The same beams with the same spans: they are counted on the named plan,
 * and the other one belongs to its floor. Two plans that both name a floor are two floors.
 */
const oneFloorOnTwoSheets = (sheets: SheetFacts[], remarks: string[]): SheetFacts[] => {
  const named = sheets.flatMap((s) => s.rebar.views.filter((v) => v.beams.length >= 8 && FLOOR_WORD.test(v.title)).map((v) => ({ s, v })));
  const spans = (v: ReadView) => v.beams.filter((b) => b.length_clear_mm).map((b) => [b.mark, b.length_clear_mm!] as const);
  const sameBeams = (a: ReadView, b: ReadView) => {
    const left = spans(b);
    const all = Math.max(spans(a).length, left.length);
    let same = 0;
    for (const [mark, mm] of spans(a)) {
      const i = left.findIndex(([m, l]) => m === mark && Math.abs(l - mm) <= 0.02 * mm);
      if (i >= 0) (left.splice(i, 1), same++);
    }
    return all >= 8 && same >= 0.9 * all;
  };
  return sheets.map((s) => {
    const views = s.rebar.views.map((v) => {
      if (v.beams.length < 8 || FLOOR_WORD.test(v.title) || !(v.mesh.length || v.sets.length)) return v;
      const on = named.filter((n) => n.v !== v && sameBeams(n.v, v));
      if (on.length !== 1) return v;
      remarks.push(`${s.sheet}, ${floorName(v.title)}: the same beams as on ${on[0].s.sheet}, ${floorName(on[0].v.title)}; they are counted there once.`);
      return { ...v, title: on[0].v.title, beams: [], ...(on[0].v.repeat ? { repeat: on[0].v.repeat } : {}) };
    });
    return views.some((v, i) => v !== s.rebar.views[i]) ? { ...s, rebar: { ...s.rebar, views } } : s;
  });
};

const mostCommon = (values: number[]): number | null => {
  const n = new Map<number, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
};

export const assembleRecords = (allSheets: SheetFacts[], settingsIn: Partial<SteelSettings> = {}, rules: readonly SteelRule[] = RULES): Assembled => {
  const settings: SteelSettings = { ...DEFAULT_SETTINGS, ...settingsIn };
  const records: BarRecord[] = [];
  const volumes: ConcreteVolume[] = [];
  const unread: Assembled["unread"] = [];
  const remarks: string[] = [];
  const sheets = oneFloorOnTwoSheets(allSheets, remarks);
  /** elements with a member of unknown volume: no kg/m³ for them, it would be too high */
  const noVolume = new Set<SteelElement>();
  const repeated = new Set<ReadView>();
  const repeatedAt: Assembled["repeated"] = [];
  const members: ConcreteMember[] = [];
  const unknown: (ConcreteGap & { count: number })[] = [];
  /** `at`: the plan; without it the element of the whole set */
  const noConcrete = (element: SteelElement, reason: string, count: number, at?: Pick<ConcreteGap, "sheet" | "page" | "view">) => void unknown.push({ element, reason, count, ...at });

  // ---- schedules and notes of the whole set -------------------------------------------------
  const schedules: Record<ReadSchedule["kind"], Map<string, ScheduleRow>> = {
    beam: new Map(), tie_beam: new Map(), slab: new Map(), column: new Map(), footing: new Map(), wall: new Map(),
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

  // one floor is often split over two sheets: beams and thicknesses on one, mesh and bars on the other
  const sameFloor = new Map<string, ReadView[]>();
  for (const s of sheets)
    for (const v of s.rebar.views) {
      const floor = floorName(v.title);
      if (floor !== "-") sameFloor.set(floor, [...(sameFloor.get(floor) ?? []), v]);
    }
  const beside = (v: ReadView): ReadView[] => (sameFloor.get(floorName(v.title)) ?? []).filter((o) => o !== v && !(v.beams.length && o.beams.length));
  const footingsMarked = sheets.some((s) => s.rebar.views.some((v) => v.marks.footing.length));

  const seen = new Map<string, string>();
  for (const s of sheets)
    for (const v of s.rebar.views) {
      // the same plan printed on two sheets is counted once
      const marks = [...v.beams, ...v.sets, ...v.counted].map((x) => x.text).sort();
      const same = marks.length >= 5 ? JSON.stringify([v.title.toUpperCase().replace(/\W+/g, " ").trim(), marks, v.marks.footing.length]) : "";
      if (same && seen.has(same)) {
        remarks.push(`${s.sheet}, ${floorName(v.title)}: the same plan as on ${seen.get(same)}; counted once.`);
        repeated.add(v);
        repeatedAt.push({ sheet: s.sheet, page: s.page, view: v.view_id });
        continue;
      }
      if (same) seen.set(same, s.sheet);
      readView(s, v);
    }
  columns();
  walls();
  for (const r of records) {
    const row = r.element in schedules ? schedules[r.element as ReadSchedule["kind"]].get(r.mark) : undefined;
    if (row?.copied) Object.assign(r, { reason: why(r.reason, { linked: ["its schedule row"] }), ...(r.status === "read" ? { status: "estimated" } : {}) });
  }
  if (records.length) sections();
  const { concrete, concreteGaps, concreteMissing } = knownConcrete(members, unknown);
  for (const m of concreteMissing) remarks.push(`Concrete: ${m.count} of ${m.of} ${m.element.replace("_", " ")} members could not be measured and are not in the figure: ${m.reason}.`);
  return {
    records, unread, remarks, repeated: repeatedAt,
    volumes: volumes.filter((v) => !noVolume.has(v.element)),
    concrete, concreteGaps, concreteMissing,
  };

  // ---- steel drawn only in sections -------------------------------------------------------------
  /** Often the same bars as on the plans, but not always (parapets, kerbs, beams without a mark): open until someone compares them. */
  function sections() {
    for (const s of sheets) {
      const d = s.rebar.section_bars;
      if (!d) continue;
      records.push({
        id: `${s.sheet}-${s.page}-sections`, rule: "ADD-COUNT", sheet: s.sheet, page: s.page, floor: "", element: "other", mark: "", role: "additional",
        dia_mm: 0, measure: null, times: d.sections.length || 1, status: "open", check: "sections", at: d.bbox,
        reason: `bars drawn in the sections of ${s.sheet}${d.sections.length ? ` (${d.sections.map((x) => x.replace(/^[A-Za-z. ]*\(?\s*|\s*\)?$/g, "")).join(", ")})` : ""} are not taken off; compare them with the plans`,
        evidence: [d.sections.join(", "), d.bars.join(", ")].filter(Boolean).join(": "),
      });
    }
  }

  // ---- one plan -----------------------------------------------------------------------------
  function readView(s: SheetFacts, v: ReadView) {
    const floor = floorName(v.title);
    const where = `${s.sheet}, ${floor}`;
    const here = { sheet: s.sheet, page: s.page, view: v.view_id };
    let n = 0;
    const copies = floorsOf(v);
    if (copies > 1) remarks.push(`${where}: this plan stands for ${copies} identical floors, so its bars count ${copies} times.`);
    for (const f of v.note_flags ?? []) remarks.push(`${where}: please check this note, it may change "${ruleOf(f.rule as RuleId, rules).title}": ${f.text}`);
    const add = (r: Omit<BarRecord, "id" | "sheet" | "floor" | "page" | "times"> & { times?: number }) =>
      records.push({ ...r, times: (r.times ?? 1) * copies, id: `${s.sheet}-${s.page}-${v.view_id}-${String(++n).padStart(3, "0")}`, sheet: s.sheet, floor, page: s.page, view: v.view_id });
    const addVolume = (element: SteelElement, m3: number) => volumes.push({ element, floor, m3: m3 * copies });
    const addConcrete = (m: Omit<ConcreteMember, "floor" | "sheet" | "page" | "view" | "m3">) =>
      members.push({ ...m, count: m.count * copies, floor, sheet: s.sheet, page: s.page, view: v.view_id, m3: (m.area_m2 ?? ((m.length_mm ?? 0) * (m.width_mm ?? 0)) / 1e6) * (m.depth_mm / 1000) * m.count * copies });
    const openRecord = (rule: RuleId, element: SteelElement, role: BarRole, reason: string, x: Partial<BarRecord> = {}) =>
      add({ rule, element, role, mark: "", dia_mm: 0, measure: null, evidence: "", ...x, status: "open", reason });

    for (const u of v.unread) unread.push({ where, ...u });
    if (v.scale?.differs) {
      const shown = v.scale.from === "set" ? "the other sheets show they are" : v.scale.from === "bars" ? `${v.scale.agreeing} bars with a printed length show it is` : `${v.scale.agreeing} written dimensions show it is`;
      remarks.push(`${where}: the sheet says 1:${v.scale.stated}, but ${shown} printed at 1:${v.scale.ratio}. The measured scale is used.`);
    }

    // mesh
    const kinds = new Map(v.mesh.map((m) => [JSON.stringify([m.top, m.bottom]), m]));
    if (v.mesh.length && !v.slab) {
      for (const m of kinds.values())
        for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const)
          if (layer) openRecord("MESH", "slab", role, "the slab area could not be measured", { known: { spacing_mm: layer.spacing }, dia_mm: layer.dia, evidence: meshText(layer, role), at: m.bbox });
    } else if (kinds.size === 1 && v.slab) {
      const m = [...kinds.values()][0];
      for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const) {
        if (!layer) openRecord("MESH", "slab", role, `the mesh note gives no ${role} layer`, { at: m.bbox, known: { area_m2: v.slab.mesh_m2 } });
        else
          add({
            rule: "MESH", element: "slab", role, mark: "", dia_mm: layer.dia, status: "estimated",
            reason: "area measured on the drawing", evidence: `${meshText(layer, role)} (${v.mesh.length} notes)`, at: m.bbox, also: v.mesh.slice(1).map((x) => x.bbox),
            measure: { kind: "area", area_m2: v.slab.mesh_m2, spacing_mm: layer.spacing, directions: 2 },
          });
      }
    } else if (kinds.size > 1) {
      const rooms = new Map((v.slab?.rooms ?? []).map((z) => [z.id, z]));
      const free = [...rooms.values()].reduce((a, z) => a + z.area_m2, 0);
      // the slab over the beams is shared between the zones by their size
      const share = v.slab && free > 0 ? v.slab.mesh_m2 / free : 0;
      const linkedZones = new Set<string>();
      for (const [key, m] of kinds) {
        const zones = [...new Set(v.mesh.filter((x) => JSON.stringify([x.top, x.bottom]) === key).flatMap((x) => x.zones ?? []))].filter((z) => rooms.has(z) && !linkedZones.has(z));
        zones.forEach((z) => linkedZones.add(z));
        const area = zones.reduce((a, z) => a + rooms.get(z)!.area_m2, 0) * share;
        for (const [role, layer] of [["bottom", m.bottom], ["top", m.top]] as const) {
          if (!layer) continue;
          const x = { dia_mm: layer.dia, evidence: meshText(layer, role), at: m.bbox };
          if (!area) openRecord("MESH", "slab", role, "the plan has different meshes and their areas are not linked yet", { ...x, known: { spacing_mm: layer.spacing } });
          else
            add({ ...x, rule: "MESH", element: "slab", role, mark: "", status: "estimated", reason: `area measured on the drawing; zones linked by the AI: ${zones.join(", ")}`,
              measure: { kind: "area", area_m2: area, spacing_mm: layer.spacing, directions: 2 } });
        }
      }
      const rest = [...rooms.values()].filter((z) => !linkedZones.has(z.id)).reduce((a, z) => a + z.area_m2, 0) * share;
      if (linkedZones.size && rest > 0.01) openRecord("MESH", "slab", "bottom", `${f2(rest)} m² of slab has no mesh linked to it`);
    } else if (!beside(v).some((o) => o.mesh.length) && (v.slab || (v.beams.some((b) => !b.tie) && v.sets.some((b) => b.length_mm && b.width_mm)))) {
      openRecord("MESH", "slab", "bottom", "no mesh note was read on this plan", { known: v.slab ? { area_m2: v.slab.mesh_m2 } : {} });
    }

    // slab panels with a mark
    for (const p of v.slab?.panels ?? []) {
      const row = schedules.slab.get(p.row_mark ?? p.mark);
      if (!row?.bottom?.length && !row?.top?.length) {
        openRecord("MESH", "slab", "bottom", "no schedule row with bars for this mark", { mark: p.mark, at: p.bbox, known: { area_m2: p.area_m2 } });
        continue;
      }
      for (const b of row.bottom ?? []) {
        if (!b.spacing) openRecord("MESH", "slab", "bottom", "the schedule gives no spacing", { mark: p.mark, dia_mm: b.dia, evidence: b.text, at: p.bbox, known: { area_m2: p.area_m2 } });
        else
          add({
            rule: "MESH", element: "slab", role: "bottom", mark: p.mark, dia_mm: b.dia, status: "estimated",
            reason: why("area measured on the drawing; taken both ways", p), evidence: `${p.mark}: ${b.text}`, at: p.bbox,
            measure: { kind: "area", area_m2: p.area_m2, spacing_mm: b.spacing, directions: 2 },
          });
      }
      const edges_mm = v.scale ? Math.round((2 * (p.bbox[2] - p.bbox[0] + p.bbox[3] - p.bbox[1])) / v.scale.pt_per_mm) : 0;
      for (const b of row.top ?? []) {
        const x = { mark: p.mark, dia_mm: b.dia, evidence: `${p.mark} top: ${b.text}`, at: p.bbox };
        if (!b.spacing || !edges_mm) openRecord("SLAB-TOP", "slab", "special_top", "the length of slab top bars (C1) is not given", { ...x, known: b.spacing ? { spacing_mm: b.spacing } : {} });
        else
          add({ ...x, rule: "SLAB-TOP", element: "slab", role: "special_top", status: "estimated",
            reason: `the schedule gives no length: over the ${f2(edges_mm / 1000)} m of edges of the panel, ${settings.supportReach_m} m to each side`,
            measure: { kind: "spread", width_mm: edges_mm, spacing_mm: b.spacing, length_mm: 2000 * settings.supportReach_m } });
      }
    }

    // slab concrete, by printed thickness
    if (v.slab && !slabBeside(v)) {
      const zones = v.slab.by_thickness?.length ? withDrops(v) : thicknessBeside(v);
      if (!zones.length) noConcrete("slab", "no slab thickness is printed on the plan", Infinity, here);
      const edges = v.slab.outline.reduce((a, [x, y], i, all) => a + Math.hypot(x - all[(i + 1) % all.length][0], y - all[(i + 1) % all.length][1]), 0) / (v.scale?.pt_per_mm ?? Infinity) / 1000;
      const largest = Math.max(...zones.map((z) => z.area_m2));
      for (const z of zones)
        addConcrete({ element: "slab", mark: "", count: 1, area_m2: z.area_m2, depth_mm: z.mm, ...(z.area_m2 === largest ? { edge_m: edges } : {}), ...(z.assumed || z.split ? { assumed: z.assumed ?? (z.drop ? "drop panels without a closed outline, as large as the others" : "the nearest printed thickness where one part of the slab has several") } : {}) });
      if (v.slab.stairs_m2 > 0) noConcrete("stair", "the thickness of the stairs is not printed on the plan", Infinity, here);
    } else if (!v.slab && v.beams.some((b) => !b.tie) && !beside(v).some((o) => o.slab)) noConcrete("slab", `${floor}: the slab area could not be measured`, Infinity, here);

    // additional bars
    const stairNotes = v.sets.filter((b) => b.stair && !b.stair_layer && !(b.length_mm && b.width_mm)).length;
    const below = !v.slab && /\b(FOUNDATIONS?|FOOTINGS?|RAFT)\b/i.test(v.title);
    for (const b of v.sets) {
      const base = { rule: "ADD-SET" as const, element: (b.stair ? "stair" : below ? "footing" : "slab") as SteelElement, role: "additional" as const, mark: "", dia_mm: b.dia, at: b.bbox };
      if (!b.length_mm || !b.width_mm) {
        const isStarter = b.starter || (!v.mesh.length && !v.slab && !below);
        const x = { dia_mm: b.dia, mark: "", at: b.bbox, role: "additional" as const, evidence: b.text, times: b.both_faces ? 2 : 1, status: "estimated" as const };
        if (b.stair && v.slab?.stairs_m2) {
          const share = b.stair_layer ? v.slab.stairs_m2 : v.slab.stairs_m2 / stairNotes;
          add({ ...x, rule: "STAIR", element: "stair", reason: `${f2(share)} m² of the ${f2(v.slab.stairs_m2)} m² of stairs on the plan${b.stair_by_note ? "; taken as a stair bar because the stair has the same note" : ""}`,
            measure: { kind: "area", area_m2: share * (1 + settings.stairSlopePercent / 100), spacing_mm: b.spacing, directions: 1 } });
          continue;
        }
        if (!b.stair && b.own_area_m2) {
          add({ ...x, rule: "ADD-PART", element: "slab", reason: "area measured on the drawing; bars in one direction", measure: { kind: "area", area_m2: b.own_area_m2, spacing_mm: b.spacing, directions: 1 } });
          continue;
        }
        if (isStarter && b.drawn_count) {
          add({ ...x, rule: "STARTER", element: "stair", reason: `${b.drawn_count} bars are drawn`, evidence: `${b.text}, ${b.drawn_count} bars`, measure: { kind: "count", count: b.drawn_count, length_m: (settings.starterDiameters * b.dia) / 1000 } });
          continue;
        }
        if (!isStarter && !b.stair && (b.length_mm ?? b.drawn_length_mm) && (b.width_mm ?? b.drawn_width_mm)) {
          const [length_mm, width_mm] = [(b.length_mm ?? b.drawn_length_mm)!, (b.width_mm ?? b.drawn_width_mm)!];
          add({ ...x, rule: "ADD-DRAWN", element: "slab", reason: "length measured on the drawn bar; width from the arrow that crosses it", evidence: `${b.text}, L ≈ ${length_mm}, W = ${width_mm}`, measure: { kind: "spread", width_mm, spacing_mm: b.spacing, length_mm } });
          continue;
        }
        openRecord("ADD-SET", isStarter ? "stair" : base.element, "additional",
          b.stair ? "stair bars: length and width are not printed on the plan"
            : b.own_area_m2 ? `this part of the slab (${f2(b.own_area_m2)} m²) has its own bars and their direction is not printed; the general mesh is not counted here`
            : isStarter ? "starter bars: length and width are not printed"
              : !b.length_mm ? "no length (L) printed beside the bar" : "no width found for this bar",
          { ...base, element: isStarter ? "stair" : base.element, evidence: b.text, times: b.both_faces ? 2 : 1,
            known: { spacing_mm: b.spacing, ...(b.length_mm ? { length_mm: b.length_mm } : {}), ...(b.width_mm ? { width_mm: b.width_mm } : {}) } });
        continue;
      }
      add({
        ...base, status: b.linked?.length ? "estimated" : "read", times: b.both_faces ? 2 : 1,
        reason: b.linked?.length ? why("", b) : b.width_from === "text" ? "width read from the text; its arrow could not be checked" : b.width_from === "arrow" ? "width found by its arrow" : "",
        evidence: `${b.text}, L = ${b.length_mm}, W = ${b.width_mm}`,
        measure: { kind: "spread", width_mm: b.width_mm, spacing_mm: b.spacing, length_mm: b.length_mm },
      });
    }
    for (const b of v.counted) {
      const base = { rule: "ADD-COUNT" as const, element: below ? ("footing" as const) : ("slab" as const), role: "additional" as const, mark: "", dia_mm: b.dia, evidence: b.text, at: b.bbox };
      if (!b.length_mm) openRecord("ADD-COUNT", base.element, "additional", "the drawn bar could not be found", { ...base, known: { count: b.count * b.faces } });
      else add({ ...base, status: b.printed && !b.linked?.length ? "read" : "estimated", reason: b.linked?.length ? why("", b) : b.printed ? "" : "length measured on the drawn bar", measure: { kind: "count", count: b.count * b.faces, length_m: b.length_mm / 1000 } });
    }

    // the slab beside a beam nobody linked: the thickness most of the floor has
    const mainSlab = [...(v.slab?.by_thickness ?? [])].sort((x, y) => y.area_m2 - x.area_m2)[0]?.mm ?? mostCommon(v.thickness.map((t) => t.mm));

    // beams and tie beams
    for (const b of v.beams) if (!b.same_as) beam(b);
    if (!v.beams.some((b) => b.tie)) for (const b of stripBeams(v)) beam(b);
    commonBars();

    // footings
    const footingMarks = v.marks.footing.length || footingsMarked ? v.marks.footing : byDrawnSize();
    const footings = countMarks(footingMarks.map((m) => m.mark));
    for (const [mark, times] of footings) {
      const first = footingMarks.find((m) => m.mark === mark);
      const row = schedules.footing.get(first?.row_mark ?? mark);
      const at = first?.bbox;
      const also = footingMarks.filter((m) => m.mark === mark && m !== first).map((m) => m.bbox);
      const [l, w, d] = row?.rc_mm ?? [];
      if (!row || !l || !w) {
        openRecord("FOOTING", "footing", "bottom", row ? "the schedule gives no size" : "no schedule row for this mark", { mark, times, at, also });
        noVolume.add("footing");
        noConcrete("footing", `${mark}: no size in the schedule`, times, here);
        continue;
      }
      if (d) addConcrete({ element: "footing", mark, count: times, length_mm: l, width_mm: w, depth_mm: d });
      else noConcrete("footing", `${mark}: no depth in the schedule`, times, here);
      const [pl, pw, pd] = row.pc_mm ?? [];
      if (pl && pw && pd) addConcrete({ element: "footing", plain: true, mark, count: times, length_mm: pl, width_mm: pw, depth_mm: pd });
      addVolume("footing", (l * w * (d ?? 0) * times) / 1e9);
      for (const role of ["bottom", "top"] as const) {
        const bars = row[role] ?? [];
        // first bar note runs along the length, second along the width; a single note is both ways
        const two = bars.length === 1 ? [bars[0], bars[0]] : bars.slice(0, 2);
        two.forEach((bar, i) => {
          const [length_mm, width_mm] = i === 0 ? [l, w] : [w, l];
          if (!bar.spacing) openRecord("FOOTING", "footing", role, "the schedule gives no spacing", { mark, times, dia_mm: bar.dia, evidence: bar.text, at, also, known: { width_mm, length_mm } });
          else
            add({
              rule: "FOOTING", element: "footing", role, mark, times, dia_mm: bar.dia, status: first?.linked?.length || first?.by_size ? "estimated" : "read", reason: why(first?.by_size ? "no mark on the plan: the only type of the schedule with the drawn size" : "", first), at, also,
              evidence: `${mark}: ${l}×${w}×${d ?? "?"}, ${bar.text}`,
              measure: { kind: "spread", width_mm, spacing_mm: bar.spacing, length_mm },
            });
        });
      }
    }

    /** Footings without a mark: the drawn rectangle has the size of exactly one type of the schedule. */
    function byDrawnSize(): ReadMark[] {
      const near = (a: number, b: number) => Math.abs(a - b) <= 25;
      const overlap = (a: readonly number[], b: readonly number[]) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 2 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2;
      const inside = (a: readonly number[], b: readonly number[]) => overlap(a, b) && (a[0] + a[2]) / 2 > b[0] && (a[0] + a[2]) / 2 < b[2] && (a[1] + a[3]) / 2 > b[1] && (a[1] + a[3]) / 2 < b[3];
      const marks: ReadMark[] = [];
      const other: NonNullable<ReadView["footprints"]> = [];
      for (const f of v.footprints ?? []) {
        const types = [...schedules.footing.values()].filter((r) => {
          const [l, w] = [...(r.rc_mm ?? []).slice(0, 2)].sort((a, b) => b - a);
          const pc = [...(r.pc_mm ?? []).slice(0, 2)].sort((a, b) => b - a);
          return l && w && near(l, f.size_mm[0]) && near(w, f.size_mm[1]) && (!pc.length || near((pc[0] - l) / 2, f.plain_mm));
        });
        if (types.length === 1) marks.push({ mark: types[0].mark, bbox: f.bbox, by_size: true });
        else if (types.length) openRecord("FOOTING", "footing", "bottom", "no mark on the plan, and several types of the schedule have this size", { at: f.bbox, evidence: types.map((t) => t.mark).join(", ") });
        else other.push(f);
      }
      for (const [i, f] of other.entries())
        if (f.corners === 4 && !marks.some((m) => inside(m.bbox, f.bbox) || inside(f.bbox, m.bbox)) && !other.slice(0, i).some((o) => inside(o.bbox, f.bbox) || inside(f.bbox, o.bbox))) {
          openRecord("FOOTING", "footing", "bottom", "no type of the schedule has the drawn size", { at: f.bbox, evidence: `${f.size_mm[0]}×${f.size_mm[1]}` });
          noVolume.add("footing");
          noConcrete("footing", `${f.size_mm[0]}×${f.size_mm[1]}: no size in the schedule`, 1, here);
        }
      return marks;
    }

    function beam(b: ReadBeam): void {
      const tie = b.tie;
      const element: SteelElement = tie ? "tie_beam" : "beam";
      const row = (tie ? schedules.tie_beam : schedules.beam).get(b.row_mark ?? b.mark) ?? (tie ? unnumberedTie(b) : undefined);
      const base = { element, mark: b.mark, at: b.bbox };
      const full = settings.beamLength === "centre" ? b.length_centre_mm : b.length_clear_mm;
      const piece = !full && !!b.piece_mm;
      const rule = (r: RuleId): RuleId => (piece ? "SHORT-PIECE" : tie ? "TIE-BEAM" : r);
      // its concrete needs no schedule row when the size stands on the plan
      const width = b.b_mm ?? row?.b_mm ?? null;
      const depth = b.h_mm ?? row?.h_mm ?? null;
      // 120/250X1000: two widths in one section; 250x1000/700: two depths
      const sizes = b.stepped ? stepSizes(b.text) : null;
      const clear = b.length_clear_mm || b.piece_mm;
      if (width && depth && clear) {
        const beside = tie ? 0 : (b.slab_mm ?? mainSlab ?? 0);
        const mean = sizes ? (sizes.widths[0] + sizes.widths[1]) / 2 : width;
        addConcrete({ element, mark: b.mark, count: 1, length_mm: clear, width_mm: mean, depth_mm: (sizes?.depth ?? depth) - beside, ...(beside ? { slab_mm: beside } : {}),
          ...(sizes ? { assumed: "the mean width for stepped beams" } : piece ? { assumed: "short pieces at the length the beam beside them leaves" } : {}) });
      } else noConcrete(element, clear ? `${b.mark}: no size on the plan or in a schedule` : `${b.text}: the span could not be measured`, 1, here);
      if (!row) {
        openRecord(rule("BEAM-BOTTOM"), element, "bottom", "no schedule row for this mark", { ...base, evidence: b.text });
        return;
      }
      const mm = full || b.piece_mm;
      if (!mm) {
        openRecord(rule("BEAM-BOTTOM"), element, "bottom", "the span could not be measured", { ...base, evidence: b.text });
        return;
      }
      const L = mm / 1000;
      const span = `${b.text}, ${f2(L)} m`;
      const measured = why([
        piece ? "length left after the beam beside it" : "length measured on the drawing",
        b.by_width ? `no mark on the plan: ${row.mark} is the only tie beam with the drawn width` : row.mark !== (b.row_mark ?? b.mark) ? `the mark has no number: ${row.mark} by the note or the size` : "",
      ].filter(Boolean).join("; "), b);
      // its bars are not in the counted total, so its concrete is not in the kg/m³ either
      if (width && depth && b.length_clear_mm && !b.stepped) addVolume(element, (width * depth * b.length_clear_mm) / 1e9);
      else if (!piece) noVolume.add(element);

      const along = (r: RuleId, role: BarRole, bar: ReadBar, length_m: number, status: RecordStatus = "estimated", reason = measured): void => {
        if (!bar.count) openRecord(rule(r), element, role, "the schedule gives no number of bars", { ...base, dia_mm: bar.dia, known: { length_m }, evidence: `${span}: ${bar.text}` });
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

      // extra top bars near the supports: each end takes the kind that belongs to it
      const share = settings.supportShare;
      const inner = (b.continues ?? [false, false]).filter(Boolean).length;
      const sameAsHangers = (bars: ReadBar[]) => JSON.stringify(bars.map((x) => x.text)) === JSON.stringify((row.hangers ?? []).map((x) => x.text));
      for (const [bars, ends, part, name] of [
        [row.top_inner, inner, share.inner, "inner support"],
        [row.top_outer, 2 - inner, share.outer, "outer end"],
        [row.top_cantilever, 1, share.cantilever, "cantilever"],
        // "left, middle, right" with the same bars in all three is one set of bars that runs through
        [row.top_left && sameAsHangers(row.top_left) ? [] : row.top_left, 1, share.inner, "left end"],
        [row.top_right && sameAsHangers(row.top_right) ? [] : row.top_right, 1, share.inner, "right end"],
      ] as const)
        for (const bar of bars ?? []) {
          if (!ends) continue;
          const ev = { ...base, dia_mm: bar.dia, evidence: `${span}: ${bar.text}, ${name}` };
          if (!bar.count) openRecord("BEAM-SUPPORT", element, "special_top", "the schedule gives no number of bars", ev);
          else add({ ...ev, rule: "BEAM-SUPPORT", role: "special_top", times: ends, status: "estimated", reason: `no length is given: ${part}% of the span at each ${name}`, measure: { kind: "count", count: bar.count, length_m: (L * part) / 100 } });
        }

      // stirrups
      const ends = row.links_ends ?? [];
      const middle = row.links_middle ?? [];
      const zones: [ReadBar, number, string][] =
        row.links?.length ? row.links.map((x) => [x, 1, ""])
          : ends.length && middle.length && (ends[0].spacing !== middle[0].spacing || ends[0].dia !== middle[0].dia)
            ? [[ends[0], settings.closeZonePercent / 100, "F1"], [middle[0], 1 - settings.closeZonePercent / 100, "G1"]]
            : (ends.length ? ends : middle).slice(0, 1).map((x) => [x, 1, ""]);
      if (!zones.length) openRecord(rule("BEAM-LINK"), element, "link", "the schedule gives no stirrups", { ...base, evidence: span });
      for (const [bar, share, zone] of zones) {
        if (share <= 0) continue;
        const ev = { ...base, dia_mm: bar.dia, known: { run_m: L * share, ...(bar.spacing ? { spacing_mm: bar.spacing } : {}) }, evidence: `${span}: ${zone ? `${zone} ` : ""}${bar.text}` };
        if (b.stepped && (!sizes || !bar.spacing)) openRecord(rule("BEAM-LINK"), element, "link", "stepped section (like 120/250): the stirrup shape is not known", ev);
        else if (sizes)
          add({
            ...ev, rule: "STEP-LINK", role: "link", times: bar.count ?? 1, status: "estimated",
            reason: `stepped section: a closed stirrup around each part, ${sizes.widths.join(" and ")} mm wide and together ${sizes.depth} mm deep${zone ? `; ${zone} zone taken as ${Math.round(share * 100)}% of the span` : ""}`,
            measure: { kind: "links", perimeter_m: sizes.widths.reduce((a, w) => a + linkPerimeter(w, sizes.depth / 2, settings), 0), run_m: L * share, spacing_mm: bar.spacing! },
          });
        else if (!width || !depth || !bar.spacing) openRecord(rule("BEAM-LINK"), element, "link", "section or spacing is missing", ev);
        else {
          const branches = width >= (notes.four_branches?.from_width_mm ?? settings.fourBranchesFrom_mm) ? 2 : 1;
          add({
            ...ev, rule: rule("BEAM-LINK"), role: "link", times: branches * (bar.count ?? 1), status: "estimated",
            reason: zone ? `${measured}; ${zone} zone taken as ${Math.round(share * 100)}% of the span` : measured,
            measure: { kind: "links", perimeter_m: linkPerimeter(width, depth, settings), run_m: L * share, spacing_mm: bar.spacing },
          });
        }
      }
      for (const bar of row.links_inner ?? []) openRecord(rule("BEAM-LINK"), element, "link", "inner stirrups: their size is not given", { ...base, dia_mm: bar.dia, known: { run_m: L, ...(bar.spacing ? { spacing_mm: bar.spacing } : {}) }, evidence: `${span}: ${bar.text}` });

      // side bars
      for (const bar of row.side ?? []) {
        // "T12@200": a row every 200 mm of the depth, one bar on each side
        const rows = !bar.count && bar.spacing && depth ? Math.max(0, ...sideRows(depth, [tie ? 0 : (b.slab_mm ?? mainSlab ?? 0)], { spacing: bar.spacing, over_depth_mm: 0 })) : 0;
        along("BEAM-SIDE", "side", rows ? { ...bar, count: 2 * rows } : bar, L);
      }
      if (!tie && !row.side?.length && depth) {
        const r = notes.side_bars ?? defaultSideBars(settings);
        const slabs = b.slab_mm ? [b.slab_mm] : [...new Set(v.thickness.map((t) => t.mm))];
        const rows = sideRows(depth, slabs, r);
        const needed = rows.map((n) => n > 0);
        if (b.slab_mm && !b.stepped) remarks.push(`${where}: ${span} has a ${b.slab_mm} mm slab beside it, linked by the AI, so it has ${rows[0] ? `${rows[0]} row(s) of` : "no"} side bars. Please check.`);
        const ev = { ...base, dia_mm: r.dia, known: { length_m: L }, evidence: `${span}: ${r.count}T${r.dia} every ${r.spacing} mm when deeper than ${r.over_depth_mm} below the slab` };
        const own = b.stepped ? notes.broken_beams?.side : undefined;
        if (b.stepped && (own || needed.some(Boolean))) {
          const bars = own ?? r;
          const count = bars.count * Math.max(...sideRows(depth, slabs, own ? { spacing: own.spacing, over_depth_mm: 0 } : r));
          add({ ...ev, rule: "STEP-SIDE", role: "side", status: "estimated", dia_mm: bars.dia, evidence: `${span}: ${bars.count}T${bars.dia} every ${bars.spacing} mm`,
            reason: own ? "stepped section: side bars from the drawing's note for broken beams" : "stepped section: the side bars of a straight beam", measure: { kind: "count", count, length_m: L } });
        } else if (rows.length > 1)
          add({ ...ev, rule: "SIDE-SLAB", role: "side", status: "estimated", reason: `${slabs.length} slab thicknesses on this plan: the thinnest, ${Math.min(...slabs)} mm, is used`, measure: { kind: "count", count: r.count * Math.max(...rows), length_m: L } });
        else if (rows[0]) add({ ...ev, rule: "BEAM-SIDE", role: "side", status: "estimated", reason: measured, measure: { kind: "count", count: r.count * rows[0], length_m: L } });
      }
    }

    /** C5: top bars two beams in one line share over their support, once for each support. */
    function commonBars() {
      const beams = v.beams.filter((b) => !b.same_as && !b.tie && b.strip);
      const along = (b: ReadBeam) => b.strip![2] - b.strip![0] >= b.strip![3] - b.strip![1];
      const ends = (b: ReadBeam) => (along(b) ? [b.strip![0], b.strip![2], b.strip![1], b.strip![3]] : [b.strip![1], b.strip![3], b.strip![0], b.strip![2]]);
      for (const b of beams) {
        if (!b.continues?.[1] || !v.scale) continue;
        const [, hi, c0, c1] = ends(b);
        const next = beams
          .filter((o) => o !== b && along(o) === along(b) && ends(o)[0] >= hi && Math.min(ends(o)[3], c1) > Math.max(ends(o)[2], c0))
          .sort((x, y) => ends(x)[0] - ends(y)[0])[0];
        const support = next ? (ends(next)[0] - hi) / v.scale.pt_per_mm : Infinity;
        if (!next || support > 2000) continue;
        const pair = [b.row_mark ?? b.mark, next.row_mark ?? next.mark];
        const rows = pair.flatMap((m) => schedules.beam.get(m) ?? []).filter((r) => r.common?.length);
        if (!rows.length) continue;
        const names = pair.join("-");
        const base = { element: "beam" as const, role: "special_top" as const, mark: names, at: b.bbox, also: [next.bbox] };
        const bar = rows.flatMap((r) => {
          const pairs = (r.common_between ?? "").toUpperCase().split(/\s*,\s*/);
          const i = pairs.findIndex((p) => p === names || p === [...pair].reverse().join("-"));
          return i >= 0 && pairs.length === r.common!.length ? [r.common![i]] : i >= 0 && r.common!.length === 1 ? [r.common![0]] : [];
        })[0];
        const evidence = bar ? `${names}: ${bar.text}` : rows.map((r) => `${r.common_between ?? r.mark}: ${r.common!.map((x) => x.text).join(", ")}`).join("; ");
        if (!bar?.count) openRecord("BEAM-COMMON", "beam", "special_top", "the schedule does not name common top bars (C5) for these two beams", { ...base, evidence });
        else
          add({ ...base, rule: "BEAM-COMMON", dia_mm: bar.dia, evidence, status: "estimated", reason: `no length is given: ${f2(support / 1000)} m of support and ${settings.supportReach_m} m to each side`,
            measure: { kind: "count", count: bar.count, length_m: support / 1000 + 2 * settings.supportReach_m } });
      }
    }
  }

  /** The floor is also measured on another sheet, and its concrete is counted there: where the thicknesses are printed. */
  function slabBeside(v: ReadView): boolean {
    const order = (o: ReadView) => sheets.findIndex((s) => s.rebar.views.includes(o));
    const mine = !!v.slab?.by_thickness?.length;
    return beside(v).some((o) => o.slab?.by_thickness?.length && (!mine || order(o) < order(v)));
  }

  /** Drop panels without an outline of their own take the usual size of that thickness on the other plans. */
  function withDrops(v: ReadView): Zone[] {
    const zones: Zone[] = v.slab!.by_thickness!;
    if (zones.some((z) => z.drop)) return zones;
    const closed = sheets.flatMap((s) => s.rebar.views.flatMap((o) => (o.slab?.by_thickness ?? []).filter((z) => z.drop && !z.split)));
    const mm = mostCommon(closed.flatMap((z) => Array<number>(z.drop ?? 0).fill(z.mm)));
    const of = closed.filter((z) => z.mm === mm);
    const n = v.thickness.filter((t) => t.mm === mm).length;
    const rest = zones.filter((z) => z.mm !== mm);
    const sum = (list: { area_m2: number }[]) => list.reduce((a, z) => a + z.area_m2, 0);
    const area_m2 = (n * sum(of)) / of.reduce((a, z) => a + (z.drop ?? 0), 0);
    if (!mm || n < 3 || !rest.some((z) => z.mm < mm) || area_m2 >= sum(zones) - sum(rest)) return zones;
    const scale = (sum(zones) - area_m2) / sum(rest);
    return [{ mm, area_m2, split: true, drop: n }, ...rest.map((z) => ({ ...z, area_m2: z.area_m2 * scale, split: true }))];
  }

  /** A floor whose thickness is printed on its other sheet: one figure covers it all, of several the one printed most. */
  function thicknessBeside(v: ReadView): Zone[] {
    const printed = beside(v).flatMap((o) => o.thickness.map((t) => t.mm));
    const mm = mostCommon(printed);
    if (!mm || !v.slab) return [];
    const area_m2 = v.slab.gross_m2 - v.slab.openings_m2 - v.slab.stairs_m2;
    return [{ mm, area_m2, split: false, ...(new Set(printed).size > 1 ? { assumed: "the thickness printed most often on the other sheet of this floor" } : {}) }];
  }

  /** "TB (350X600)" without a number: the type of that size, or the one a written note names. */
  function unnumberedTie(b: ReadBeam): ScheduleRow | undefined {
    if (/\d/.test(b.mark)) return undefined;
    const fits = (r: ScheduleRow) => (!b.b_mm || !r.b_mm || b.b_mm === r.b_mm) && (!b.h_mm || !r.h_mm || b.h_mm === r.h_mm);
    const rows = [...schedules.tie_beam.values()].filter(fits);
    const named = notes.all_tie_beams && schedules.tie_beam.get(notes.all_tie_beams.mark);
    return rows.length === 1 ? rows[0] : named && fits(named) ? named : undefined;
  }

  /** Tie beams without any mark: pairs of lines as wide as exactly one type of the schedule. */
  function stripBeams(v: ReadView): ReadBeam[] {
    const rows = [...schedules.tie_beam.values()].filter((r) => r.b_mm && r.h_mm);
    return (v.strips ?? []).flatMap((x) => {
      const types = rows.filter((r) => Math.abs(r.b_mm! - x.width_mm) <= Math.max(5, 0.02 * r.b_mm!));
      if (types.length !== 1 || x.length_mm < 1000) return [];
      const [r] = types;
      return [{ mark: r.mark, text: `${r.mark} (${r.b_mm}X${r.h_mm})`, b_mm: r.b_mm!, h_mm: r.h_mm!, stepped: false, tie: true, by_width: true, bbox: x.bbox, length_clear_mm: x.length_mm, length_centre_mm: x.length_mm }];
    });
  }

  // ---- storeys: heights from the printed levels -------------------------------------------------
  function storeyLevels() {
    const plain = (name: string) => name.toUpperCase().replace(/\b(FLOOR|LEVELS?|THE)\b/g, " ").replace(/\bFOUNDATIONS\b/, "FOUNDATION").replace(/[^A-Z0-9]+/g, " ").trim();
    const levels = sheets
      .flatMap((s) => [...s.rebar.views.map((v) => ({ title: v.title, levels: v.levels })), ...(s.rebar.levels ?? [])])
      .map((v) => ({ name: floorName(v.title).toUpperCase(), level: mostCommon(v.levels) }))
      .filter((x): x is { name: string; level: number } => x.level !== null);
    const foundation = mostCommon([...schedules.tie_beam.values()].flatMap((r) => (r.toc === undefined ? [] : [r.toc])));
    // floors in between without a level of their own: equal storeys between the nearest printed ones
    const ORDER = ["GROUND", "FIRST", "SECOND", "THIRD", "FOURTH", "FIFTH", "SIXTH", "SEVENTH", "EIGHTH"];
    const evenly = (name: string): Level | null => {
      const at = ORDER.indexOf(plain(name));
      const printed = ORDER.flatMap((o, i) => { const x = levels.find((l) => plain(l.name) === o); return x ? [{ i, level: x.level }] : []; });
      const [lo, hi] = [printed.filter((x) => x.i < at).pop(), printed.find((x) => x.i > at)];
      if (at < 0 || !lo || !hi) return null;
      const storey = (hi.level - lo.level) / (hi.i - lo.i);
      if (storey < 2.6 || storey > 5.5) return null;
      const level = lo.level + storey * (at - lo.i);
      return { level, from: f2(level), even: `equal storeys between the printed levels ${f2(lo.level)} and ${f2(hi.level)}` };
    };
    const levelOf = (name: string): Level | null => {
      const hit = levels.find((x) => plain(x.name) === plain(name)) ?? levels.find((x) => x.name.includes(name) || name.includes(x.name))
        ?? levels.find((x) => plain(x.name).startsWith(`${plain(name)} `));
      if (hit) return { level: hit.level, from: `${hit.level}` };
      if (!/FOUND|FOOTING/.test(name)) return evenly(name);
      if (foundation !== null) return { level: foundation, from: `${foundation} (top of the tie beams)` };
      const below = notes.foundation_below_ground_m?.value;
      const ground = below ? (levelOf("GROUND FLOOR")?.level ?? 0) : 0;
      return below ? { level: ground - below, from: `${f2(ground - below)} (${below} m below the ground floor)` } : null;
    };
    return (span: string) => {
      const m = span.toUpperCase().replace(/\s+/g, " ").match(/^(?:FROM )?(.+?) TO (.+)$/);
      const [lo, hi] = m ? [levelOf(m[1].trim()), levelOf(m[2].trim())] : [null, null];
      const height = lo && hi ? hi.level - lo.level : 0;
      const short = (x: string) => x.replace(/\b(FLOOR )?LEVEL\b/g, "").trim();
      return { floor: m ? floorName(`${short(m[1])} to ${short(m[2])}`) : span, height, ok: height > 0, ...(lo?.even || hi?.even ? { rests: "STOREY-EVEN" as const } : {}),
        from: height > 0 ? [`height ${f2(height)} m from the levels ${lo?.from} and ${hi?.from}`, lo?.even ?? hi?.even].filter(Boolean).join("; ") : "the levels of this storey were not found" };
    };
  }

  /** The plan with most marks of a kind, and a way to add records for them. */
  function marked(kind: "column" | "wall") {
    const plan = sheets.flatMap((s) => s.rebar.views.map((v) => ({ s, v })))
      .filter((x) => x.v.marks[kind]?.length && !repeated.has(x.v))
      .sort((a, b) => b.v.marks[kind]!.length - a.v.marks[kind]!.length)[0];
    if (!plan) return null;
    const { s, v } = plan;
    const marks = v.marks[kind]!;
    let n = 0;
    const storey: { rests?: RuleId } = {};
    return {
      s, v,
      /** the storey the next lines belong to */
      begin: (h: { rests?: RuleId }) => void (storey.rests = h.rests),
      all: countMarks(marks.map((m) => m.mark)).map(([mark, times]) => {
        const first = marks.find((m) => m.mark === mark);
        const common = { sheet: s.sheet, page: s.page, view: v.view_id, element: kind, mark, times, at: first?.bbox, also: marks.filter((m) => m.mark === mark && m !== first).map((m) => m.bbox) };
        const push = (rule: RuleId, role: BarRole, floor: string, dia_mm: number, evidence: string, measure: Measure | null, status: RecordStatus, reason: string, known?: BarRecord["known"], more = 1) =>
          records.push({ ...common, times: times * more, id: `${s.sheet}-${s.page}-${v.view_id}-${kind[0].toUpperCase()}${String(++n).padStart(3, "0")}`, rule, role, floor, dia_mm, evidence, measure, status, reason, ...(storey.rests ? { rests: storey.rests } : {}), ...(known ? { known } : {}) });
        return { mark, times, first, push };
      }),
    };
  }

  /** The concrete of one storey of a mark. */
  function storeyConcrete(kind: "column" | "wall", x: { s: SheetFacts; v: ReadView }, mark: string, times: number, st: ReadStorey, h: { floor: string; height: number; ok: boolean; rests?: RuleId }) {
    if (h.ok && st.b_mm && st.h_mm) {
      const m3 = (st.b_mm * st.h_mm * h.height * times) / 1e6;
      volumes.push({ element: kind, floor: h.floor, m3 });
      members.push({ element: kind, floor: h.floor, mark, count: times, length_mm: st.h_mm, width_mm: st.b_mm, depth_mm: h.height * 1000, m3, sheet: x.s.sheet, page: x.s.page, view: x.v.view_id,
        ...(h.rests ? { assumed: "equal storeys between two printed levels" } : st.size_from === "drawn" ? { assumed: "the size as it is drawn in the schedule" } : {}) });
      return;
    }
    noVolume.add(kind);
    noConcrete(kind, h.ok ? `${mark}: no size in the schedule` : "the levels of a storey were not found", times);
  }

  // ---- columns: marks on one plan, bars and storeys from the schedule, heights from the levels --
  function columns() {
    const plan = marked("column");
    if (!plan) return;
    const storey = storeyLevels();
    const { v } = plan;
    for (const { mark, times, first, push } of plan.all) {
      const row = schedules.column.get(first?.row_mark ?? mark);
      if (!row?.storeys?.length) {
        push("COLUMN-BAR", "vertical", floorName(v.title), 0, mark, null, "open", "no schedule row for this mark");
        noConcrete("column", `${mark}: no size in the schedule`, times);
        continue;
      }
      for (const st of row.storeys) {
        const h = storey(st.span);
        plan.begin(h);
        const { floor, height, ok } = h;
        const size = `${mark} ${st.b_mm ?? "?"}×${st.h_mm ?? "?"}`;
        const from = why(ok && st.size_from === "drawn" ? `${h.from}; the section is measured on its drawing in the schedule` : h.from, first);
        storeyConcrete("column", plan, mark, times, st, h);
        for (const b of st.bars)
          push("COLUMN-BAR", "vertical", floor, b.dia, `${size}: ${b.text}`, ok && b.count ? { kind: "count", count: b.count, length_m: height } : null, ok && b.count ? "estimated" : "open", ok && !b.count ? "the schedule gives no number of bars" : from, { ...(b.count ? { count: b.count } : {}), ...(ok ? { length_m: height } : {}) });
        const links = st.links ?? (st.shape ? shapes.get(st.shape) : undefined);
        if (!links?.length || !st.b_mm || !st.h_mm) {
          push("COLUMN-LINK", "link", floor, 0, size, null, "open", st.shape ? "the links of this shape code were not found" : "the schedule gives no links or no size");
          continue;
        }
        const named = st.shape ? `${size}, shape ${st.shape}` : size;
        // half of the bars on each long side: the inner links share all but the corner bars
        const inner = (l: ReadBar) => {
          const onSide = st.bars.reduce((a, b) => a + (b.count ?? 0), 0) / 2;
          const [short, long] = [Math.min(st.b_mm!, st.h_mm!), Math.max(st.b_mm!, st.h_mm!)];
          const known = { ...(ok ? { run_m: height } : {}), ...(l.spacing ? { spacing_mm: l.spacing } : {}) };
          const text = `${named}: ${l.text}, inner link`;
          if (!ok || !l.spacing || onSide < 3) {
            push("COLUMN-INNER", "link", floor, l.dia, text, null, "open", ok ? "the size of the inner column link is not given" : from, known);
            return;
          }
          const n = (l.count ?? 1) - 1;
          const depth = innerDepth(long, 2 * onSide, n);
          const perimeter_m = linkPerimeter(short, depth, settings);
          for (let i = 0; i < n; i++)
            push("COLUMN-INNER", "link", floor, l.dia, text, { kind: "links", perimeter_m, run_m: height, spacing_mm: l.spacing }, "estimated",
              depth ? `${onSide} bars on each long side${n > 1 ? `, shared by ${n} inner links` : ""}: inner link ${short} × ${Math.round(depth)} mm` : `a tie across the ${short} mm side`, { ...known, perimeter_m });
        };
        for (const l of links) {
          const measure: Measure | null = ok && l.spacing ? { kind: "links", perimeter_m: linkPerimeter(st.b_mm, st.h_mm, settings), run_m: height, spacing_mm: l.spacing } : null;
          push("COLUMN-LINK", "link", floor, l.dia, `${named}: ${l.text}, outer link`, measure, measure ? "estimated" : "open", from, { perimeter_m: linkPerimeter(st.b_mm, st.h_mm, settings), ...(l.spacing ? { spacing_mm: l.spacing } : {}) });
          if ((l.count ?? 1) > 1)
            inner(l);
        }
      }
    }
  }

  // ---- walls: as columns, with bars in both faces -----------------------------------------------
  function walls() {
    const plan = marked("wall");
    const onPlan = new Set(plan?.all.map((m) => m.mark));
    for (const s of sheets)
      for (const sch of s.rebar.schedules)
        for (const row of sch.kind === "wall" ? sch.rows : [])
          if (!onPlan.has(row.mark))
            records.push({ id: `${s.sheet}-${s.page}-wall-${row.mark}`, rule: "WALL", sheet: s.sheet, page: s.page, floor: "", element: "wall", mark: row.mark, role: "vertical", dia_mm: 0, measure: null, times: 1, status: "open", reason: "in the schedule, but not marked on a plan", evidence: row.mark, at: sch.bbox as BarRecord["at"] });
    if (!plan) return;
    const storey = storeyLevels();
    for (const { mark, times, first, push } of plan.all) {
      const row = schedules.wall.get(first?.row_mark ?? mark);
      if (!row?.storeys?.length) {
        push("WALL", "vertical", floorName(plan.v.title), 0, mark, null, "open", "no schedule row for this mark");
        noConcrete("wall", `${mark}: no size in the schedule`, times);
        continue;
      }
      for (const st of row.storeys) {
        const h = storey(st.span);
        plan.begin(h);
        const [thick, long] = [Math.min(st.b_mm ?? 0, st.h_mm ?? 0), Math.max(st.b_mm ?? 0, st.h_mm ?? 0)];
        const size = `${mark} ${thick || "?"}×${long || "?"}`;
        storeyConcrete("wall", plan, mark, times, st, h);
        const line = (role: BarRole, bar: ReadBar, rule: RuleId, more: number, measure: Measure | null, reason: string) =>
          push(rule, role, h.floor, bar.dia, `${size}: ${bar.text}`, h.ok && long ? measure : null, h.ok && long && measure ? "estimated" : "open", h.ok ? (long ? reason : "the schedule gives no size") : h.from, undefined, more);
        const mm = h.height * 1000;
        for (const b of st.bars) line("vertical", b, "WALL", 2, b.count ? { kind: "count", count: b.count, length_m: h.height } : null, `${h.from}; at both ends of the wall`);
        for (const b of st.vertical ?? []) line("vertical", b, "WALL", 2, b.spacing ? { kind: "spread", width_mm: long, spacing_mm: b.spacing, length_mm: mm } : null, `${h.from}; in both faces`);
        for (const b of st.horizontal ?? []) line("side", b, "WALL", 2, b.spacing ? { kind: "spread", width_mm: mm, spacing_mm: b.spacing, length_mm: long } : null, `${h.from}; in both faces`);
        for (const b of st.ties ?? []) line("link", b, "WALL-TIE", 1, b.spacing ? { kind: "spread", width_mm: long, spacing_mm: b.spacing, length_mm: (mm / b.spacing) * 2 * thick } : null, `${h.from}; the spacing is used along the wall and up it`);
      }
    }
  }
};

/** An element whose concrete is not known: of one plan, or without a plan of the whole set. */
export interface ConcreteGap { element: SteelElement; reason: string; sheet?: string; page?: number; view?: string }

/** So much of an element may be unknown on a plan: the rest is used, and what is missing is named. */
const FEW = 0.1;

/** The concrete that is complete enough to use, what is left out of it, and the few members it lacks. */
export const knownConcrete = (members: ConcreteMember[], unknown: (ConcreteGap & { count: number })[]): Pick<Assembled, "concrete" | "concreteGaps" | "concreteMissing"> => {
  const same = (g: ConcreteGap, m: ConcreteMember) => g.element === m.element && (!g.view || (g.sheet === m.sheet && g.page === m.page && g.view === m.view));
  const groups = new Map<string, typeof unknown>();
  for (const u of unknown) {
    const key = JSON.stringify([u.element, u.sheet, u.page, u.view]);
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  const concreteGaps: ConcreteGap[] = [];
  const few = new Map<SteelElement, { count: number; reasons: Set<string> }>();
  for (const group of groups.values()) {
    const { count: _, ...gap } = group[0];
    const count = group.reduce((a, g) => a + g.count, 0);
    const known = members.filter((m) => !m.plain && same(gap, m)).reduce((a, m) => a + m.count, 0);
    if (!Number.isFinite(count) || count > FEW * (known + count)) {
      concreteGaps.push(gap);
      continue;
    }
    const f = few.get(gap.element) ?? { count: 0, reasons: new Set() };
    group.forEach((g) => f.reasons.add(g.reason));
    few.set(gap.element, { ...f, count: f.count + count });
  }
  const concrete = members.filter((m) => m.m3 > 0 && !concreteGaps.some((g) => same(g, m)));
  const concreteMissing = [...few].map(([element, { count, reasons }]) => ({
    element, count, reason: [...reasons].join("; "),
    of: count + concrete.filter((m) => !m.plain && m.element === element).reduce((a, m) => a + m.count, 0),
  }));
  return { concrete, concreteGaps, concreteMissing };
};

interface Level { level: number; from: string; /** when no level is printed for it */ even?: string }

/** A part of a slab with one thickness. */
interface Zone { mm: number; area_m2: number; split: boolean; drop?: number; assumed?: string }

/** The two widths and the depth in 120/250X1000 (two widths) or 250x1000/700 (two depths, the larger counts). */
export const stepSizes = (text: string): { widths: [number, number]; depth: number } | null => {
  const m = text.match(/(\d{2,4})(?:\s*\/\s*(\d{2,4}))?\s*[xX×]\s*(\d{2,4})(?:\s*\/\s*(\d{2,4}))?/);
  if (!m || (!m[2] && !m[4])) return null;
  return { widths: [Number(m[1]), Number(m[2] ?? m[1])], depth: Math.max(Number(m[3]), Number(m[4] ?? 0)) };
};

/** Depth of an inner link of a column: the bars of a long side but the corner ones, shared by `links` links; half of all bars on each side. */
export const innerDepth = (long_mm: number, bars: number, links = 1): number => {
  const own = (bars / 2 - 2) / links;
  return own > 1 ? (long_mm * (own - 1)) / (bars / 2 - 1) : 0;
};

const countMarks = (marks: string[]): [string, number][] => {
  const n = new Map<string, number>();
  for (const m of marks) n.set(m, (n.get(m) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }));
};
/** Rows of side bars for each slab thickness it could be: one number when the thickness makes no difference. */
export const sideRows = (depth_mm: number, slabs: number[], r: { spacing: number; over_depth_mm: number }): number[] => [
  ...new Set((slabs.length ? slabs : [0]).map((t) => (depth_mm - t > r.over_depth_mm ? Math.max(1, Math.ceil((depth_mm - t) / r.spacing - 1e-9) - 1) : 0))),
];
/** The reason of a line, with what the AI linked for it. */
const why = (reason: string, x?: { linked?: string[] }) => [reason, x?.linked?.length ? `linked by the AI: ${x.linked.join("; ")}` : ""].filter(Boolean).join("; ");
const f2 = (v: number) => v.toFixed(2);
const meshText = (l: { dia: number; grade: string; spacing: number }, role: string) => `${l.grade}${l.dia}-${l.spacing} ${role}`;
