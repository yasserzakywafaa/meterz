/**
 * What the AI may do for the steel takeoff: point. It gets the numbered items of one plan, the
 * printed texts nothing has used yet, the schedule rows and the slab zones, and answers with pairs
 * of ids. There is no number in its answer, so it cannot give a weight, a length or an area: those
 * are read from the text it points at. Every link is checked here; one that points at something
 * that does not exist, or at a value the code has already read, is refused and listed.
 */

import type { Box, ReadSchedule, ReadView, SheetFacts } from "./facts";
import { defaultSideBars, sideRows } from "./assemble";
import { DEFAULT_SETTINGS, RULES, type RuleId, type SteelSettings } from "./rulebook";
import { promptRules } from "./rulesDoc";

const LINK_KINDS = ["length", "width", "schedule_row", "element", "mesh_zone", "slab_thickness"] as const;
type LinkKind = (typeof LINK_KINDS)[number];

export interface SteelLinkAnswer {
  links: { item: string; kind: LinkKind; target: string; why: string }[];
  missing: { bar: string; length: string; width: string; why: string }[];
  notes: { note: string; rule: string; why: string }[];
}

/** No union types: "" means not found. */
export const STEEL_LINK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["links", "missing", "notes"],
  properties: {
    links: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["item", "kind", "target", "why"],
        properties: { item: { type: "string" }, kind: { type: "string", enum: LINK_KINDS }, target: { type: "string" }, why: { type: "string" } },
      },
    },
    missing: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["bar", "length", "width", "why"],
        properties: { bar: { type: "string" }, length: { type: "string" }, width: { type: "string" }, why: { type: "string" } },
      },
    },
    notes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["note", "rule", "why"],
        properties: { note: { type: "string" }, rule: { type: "string", enum: RULES.map((r) => r.id) }, why: { type: "string" } },
      },
    },
  },
} as const;

export const steelLinkPrompt = (): string => `You help take off the reinforcement of ONE plan of a structural drawing. Software has read the bars, beams, marks and schedules and numbered them; the image shows the plan with those numbers (#1, #2, ...) drawn on it.

${promptRules()}

Your job is to LINK what the software could not join, by pointing at ids. You cannot return a number of your own: when a length is missing, point at the printed text (T12) that gives it.
- links: one entry per link. item = the item (#4). target = the id it belongs to:
  kind "length": the printed length of one bar of this set (T..). kind "width": the printed number on the arrow that crosses the bar, over which the bars are spread (T..). Only for items listed as missing them.
  kind "schedule_row": the schedule row (R..) for a mark that has no row of its own, e.g. a mark written slightly differently. Only when it is clearly the same type.
  kind "element": "stair" when the bar belongs to a stair, "slab" when it belongs to the slab.
  kind "mesh_zone": the slab zone (Z..) a mesh note applies to, when the plan has more than one mesh. One entry per zone.
  kind "slab_thickness": the circled slab thickness (H..) of the slab beside a beam, when it is asked for.
- missing: bars that are printed on the plan but not numbered: bar = the bar text (T..), length and width = the texts that give them, "" when there is none. Do not list bars that are already numbered, notes in legends, or typical details.
- notes: written notes (N..) that change how bars of this plan are counted, with the rule they change.
why = a few words. Leave out anything you are not sure of: an item without a link stays open and a person looks at it. Empty lists are a good answer.
Return only JSON matching the schema.`;

type Item =
  | { kind: "set" | "counted" | "mesh" | "beam"; index: number }
  | { kind: "panel" | "footing" | "column"; mark: string };

export interface LinkTask {
  items: { id: string; at: Box; text: string; item: Item }[];
  rows: { id: string; kind: ReadSchedule["kind"]; mark: string; text: string }[];
  notes: string[];
  /** false when the code has joined everything: no call is made */
  needed: boolean;
}

const SCHEDULE_OF = { footing: "footing", column: "column", panel: "slab" } as const;
const NEAR_PT = 250;
const centre = (b: Box): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const near = (a: Box, b: Box) => Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1]) <= NEAR_PT;

/** The numbered list for one plan. The same facts always give the same numbers. */
export const linkTask = (v: ReadView, sheets: SheetFacts[], noteLines: string[] = [], settings: Readonly<SteelSettings> = DEFAULT_SETTINGS): LinkTask => {
  const sideRule = sheets.map((s) => s.rebar.notes.side_bars).find(Boolean) ?? defaultSideBars(settings);
  const items: LinkTask["items"] = [];
  let needed = false;
  const rowsBy = new Map<string, Set<string>>();
  const rows: LinkTask["rows"] = [];
  for (const s of sheets)
    for (const sch of s.rebar.schedules)
      for (const r of sch.rows) {
        const seen = rowsBy.get(sch.kind) ?? new Set<string>();
        rowsBy.set(sch.kind, seen);
        if (seen.has(r.mark)) continue;
        seen.add(r.mark);
        rows.push({ id: `R${rows.length + 1}`, kind: sch.kind, mark: r.mark, text: `${sch.kind.replace("_", " ")} ${r.mark}` });
      }
  const add = (at: Box, text: string, item: Item, ask = "", worthACall = true) => {
    if (ask && worthACall) needed = true;
    items.push({ id: `#${items.length + 1}`, at, text: ask ? `${text}; MISSING: ${ask}` : text, item });
  };
  const noRow = (kind: string, mark: string) => (rowsBy.get(kind)?.size && !rowsBy.get(kind)?.has(mark) ? "schedule_row" : "");

  const meshes = new Set(v.mesh.map((m) => JSON.stringify([m.top, m.bottom])));
  v.mesh.forEach((m, index) =>
    add(m.bbox, `mesh note, top ${m.top ? `${m.top.grade}${m.top.dia}-${m.top.spacing}` : "none"}, bottom ${m.bottom ? `${m.bottom.grade}${m.bottom.dia}-${m.bottom.spacing}` : "none"}`,
      { kind: "mesh", index }, meshes.size > 1 && v.slab?.rooms?.length ? "mesh_zone" : ""));
  v.sets.forEach((b, index) =>
    add(b.bbox, `bars ${b.text}, L ${b.length_mm ?? "?"}, width ${b.width_mm ?? "?"}${b.stair ? ", on a stair" : ""}`, { kind: "set", index },
      b.stair || b.own_area_m2 || b.drawn_count || (b.drawn_length_mm && b.drawn_width_mm) ? "" : [b.length_mm ? "" : "length", b.width_mm ? "" : "width"].filter(Boolean).join(", ")));
  v.counted.forEach((b, index) => add(b.bbox, `counted bars ${b.text}, drawn length ${b.length_mm ?? "?"}`, { kind: "counted", index }, b.length_mm ? "" : "length"));
  const slabs = [...new Set(v.thickness.map((t) => t.mm))];
  v.beams.forEach((b, index) => {
    if (b.same_as) return;
    // the side bars depend on the slab only when the thicknesses give different answers
    const unsure = !b.tie && !b.stepped && !!b.h_mm && !b.slab_mm && sideRows(b.h_mm, slabs, sideRule).length > 1;
    add(b.bbox, `${b.tie ? "tie beam" : "beam"} ${b.text}`, { kind: "beam", index }, [noRow(b.tie ? "tie_beam" : "beam", b.mark), unsure ? "slab_thickness" : ""].filter(Boolean).join(", "),
      // a rule answers the slab beside a beam; the AI is only asked when it looks at this plan anyway
      !!noRow(b.tie ? "tie_beam" : "beam", b.mark));
  });
  for (const p of v.slab?.panels ?? []) add(p.bbox, `slab mark ${p.mark}`, { kind: "panel", mark: p.mark }, noRow("slab", p.mark));
  for (const kind of ["footing", "column"] as const)
    for (const mark of new Set(v.marks[kind].map((m) => m.mark)))
      add(v.marks[kind].find((m) => m.mark === mark)!.bbox, `${kind} mark ${mark}`, { kind, mark }, noRow(kind, mark));
  if ((v.texts ?? []).some((t) => t.kind === "bar")) needed = true;
  return { items, rows, notes: noteLines, needed };
};

/** The lists the AI reads beside the image. Positions are percentages of the image. */
export const linkContext = (v: ReadView, task: LinkTask, clip: Box): string => {
  const pos = (b: Box) => {
    const [x, y] = centre(b);
    return `(${Math.round((100 * (x - clip[0])) / (clip[2] - clip[0]))}%, ${Math.round((100 * (y - clip[1])) / (clip[3] - clip[1]))}%)`;
  };
  const wanted = task.items.filter((i) => /MISSING: .*(length|width)/.test(i.text));
  const bars = (v.texts ?? []).filter((t) => t.kind === "bar");
  // numbers are only worth showing near something that misses one
  const numbers = (v.texts ?? []).filter((t) => t.kind === "length" && [...wanted.map((i) => i.at), ...bars.map((b) => b.bbox)].some((b) => near(b, t.bbox)));
  return [
    `Plan: ${v.title}`,
    "Items:",
    ...task.items.slice(0, 400).map((i) => `${i.id} ${pos(i.at)} ${i.text}`),
    "Printed bar notes that are not numbered:",
    ...(bars.length ? bars.slice(0, 120).map((t) => `${t.id} ${pos(t.bbox)} ${t.text}`) : ["none"]),
    "Printed numbers near items or notes without a length or width:",
    ...(numbers.length ? numbers.slice(0, 250).map((t) => `${t.id} ${pos(t.bbox)} ${t.text}`) : ["none"]),
    "Schedule rows:",
    ...(task.rows.length ? task.rows.slice(0, 200).map((r) => `${r.id} ${r.text}`) : ["none"]),
    "Slab zones:",
    ...(v.slab?.rooms?.length ? v.slab.rooms.map((z) => `${z.id} ${pos(z.bbox)} ${z.area_m2} m²`) : ["none"]),
    "Circled slab thicknesses:",
    ...(v.thickness.length ? v.thickness.map((t, i) => `H${i + 1} ${pos([...t.at, ...t.at])} ${t.mm} mm`) : ["none"]),
    "Written notes:",
    ...(task.notes.length ? task.notes.slice(0, 80).map((n, i) => `N${i + 1} ${n}`) : ["none"]),
  ].join("\n");
};

const str = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 300) : "");
const rowsOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").slice(0, 500) : []);

export const readLinkAnswer = (raw: unknown): SteelLinkAnswer => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    links: rowsOf(r.links).flatMap((x) => {
      const kind = LINK_KINDS.find((k) => k === x.kind);
      return kind ? [{ item: str(x.item), kind, target: str(x.target), why: str(x.why) }] : [];
    }),
    missing: rowsOf(r.missing).map((x) => ({ bar: str(x.bar), length: str(x.length), width: str(x.width), why: str(x.why) })),
    notes: rowsOf(r.notes).map((x) => ({ note: str(x.note), rule: str(x.rule), why: str(x.why) })),
  };
};

const mmOf = (text: string): number | null => {
  const m = text.match(/^(?:L\s*[=:]\s*)?(\d{3,5})$/i);
  const mm = m ? Number(m[1]) : 0;
  return mm >= 300 && mm <= 20000 ? mm : null;
};

/** Put the checked links into a copy of the plan. The facts given are not changed. */
export const applyLinks = (view: ReadView, task: LinkTask, answer: SteelLinkAnswer): { view: ReadView; applied: number; refused: string[] } => {
  const v: ReadView = JSON.parse(JSON.stringify(view));
  const refused: string[] = [];
  let applied = 0;
  const items = new Map(task.items.map((i) => [i.id, i]));
  const texts = new Map((v.texts ?? []).map((t) => [t.id, t]));
  const rows = new Map(task.rows.map((r) => [r.id, r]));
  const zones = new Map((v.slab?.rooms ?? []).map((z) => [z.id, z]));
  const usedTexts = new Set<string>();
  const usedZones = new Set<string>();
  const said = (x: { linked?: string[] }, what: string, why: string) => {
    x.linked = [...(x.linked ?? []), why ? `${what} (${why})` : what];
    applied++;
  };
  /** A printed number near the item, used once. */
  const number = (id: string, at: Box): number | string => {
    const t = texts.get(id);
    if (!t) return `${id || "(empty)"} is not a text of this plan`;
    if (usedTexts.has(id)) return `${id} is linked twice`;
    if (!near(at, t.bbox)) return `${id} is too far away`;
    return mmOf(t.text) ?? `${id} "${t.text}" is not a length`;
  };

  for (const l of answer.links) {
    const no = (reason: string) => refused.push(`${l.item || "(no item)"} ${l.kind} → ${l.target || "(nothing)"}: ${reason}`);
    const found = items.get(l.item);
    if (!found) {
      no("there is no such item");
      continue;
    }
    const { item, at } = found;
    if (l.kind === "length" || l.kind === "width") {
      const bar = item.kind === "set" ? v.sets[item.index] : item.kind === "counted" && l.kind === "length" ? v.counted[item.index] : null;
      const key = `${l.kind}_mm` as "length_mm" | "width_mm";
      if (!bar) no(`this item has no ${l.kind}`);
      else if ((bar as { length_mm: number | null; width_mm?: number | null })[key]) no("the software has already read it");
      else {
        const mm = number(l.target, at);
        if (typeof mm === "string") no(mm);
        else {
          (bar as { length_mm: number | null; width_mm?: number | null })[key] = mm;
          if (l.kind === "width" && "width_from" in bar) bar.width_from = "text";
          usedTexts.add(l.target);
          said(bar, `${l.kind} "${texts.get(l.target)!.text}"`, l.why);
        }
      }
    } else if (l.kind === "schedule_row") {
      const row = rows.get(l.target);
      const schedule = item.kind === "beam" ? (v.beams[item.index].tie ? "tie_beam" : "beam") : item.kind in SCHEDULE_OF ? SCHEDULE_OF[item.kind as keyof typeof SCHEDULE_OF] : null;
      const mark = item.kind === "beam" ? v.beams[item.index].mark : "mark" in item ? item.mark : "";
      if (!row) no("there is no such schedule row");
      else if (row.kind !== schedule) no("the row is in another kind of schedule");
      else if (task.rows.some((r) => r.kind === schedule && r.mark === mark)) no("this mark has its own row");
      else {
        const members = item.kind === "beam" ? v.beams.filter((b) => b.mark === mark && b.tie === v.beams[item.index].tie)
          : item.kind === "panel" ? (v.slab?.panels ?? []).filter((p) => p.mark === mark)
            : v.marks[item.kind as "footing" | "column"].filter((m) => m.mark === mark);
        members.forEach((m) => (m.row_mark = row.mark));
        said(members[0], `schedule row ${row.mark}`, l.why);
        members.slice(1).forEach((m) => (m.linked = members[0].linked));
      }
    } else if (l.kind === "element") {
      const set = item.kind === "set" ? v.sets[item.index] : null;
      if (!set || (l.target !== "stair" && l.target !== "slab")) no("only bars can be on a stair or a slab");
      else if (set.stair !== (l.target === "stair")) {
        set.stair = l.target === "stair";
        said(set, `on the ${l.target}`, l.why);
      }
    } else if (l.kind === "mesh_zone") {
      const mesh = item.kind === "mesh" ? v.mesh[item.index] : null;
      if (!mesh) no("only a mesh note has zones");
      else if (!zones.has(l.target)) no("there is no such zone");
      else if (usedZones.has(l.target)) no("the zone has a mesh already");
      else {
        usedZones.add(l.target);
        mesh.zones = [...(mesh.zones ?? []), l.target];
        applied++;
      }
    } else {
      const beam = item.kind === "beam" ? v.beams[item.index] : null;
      const t = /^H\d+$/.test(l.target) ? v.thickness[Number(l.target.slice(1)) - 1] : undefined;
      if (!beam) no("only a beam has a slab beside it");
      else if (!t) no("there is no such thickness");
      else if (!found.text.includes("slab_thickness")) no("this beam does not depend on it");
      else if (beam.slab_mm) no("a thickness is linked already");
      else {
        beam.slab_mm = t.mm;
        applied++;
      }
    }
  }

  for (const m of answer.missing) {
    const no = (reason: string) => refused.push(`missing bar ${m.bar || "(nothing)"}: ${reason}`);
    const t = texts.get(m.bar);
    if (!t || t.kind !== "bar") {
      no("it is not an unused bar note of this plan");
      continue;
    }
    if (usedTexts.has(m.bar)) {
      no("it is used already");
      continue;
    }
    const bar = t.text.match(/^(\d{1,2})?\s*([TYHRDØø∅Φφ])\s*(\d{1,2})(?:\s*[-@/]\s*(\d{2,3}))?/i);
    if (!bar) {
      no("the note could not be read");
      continue;
    }
    const sizes = { length: null as number | null, width: null as number | null };
    for (const k of ["length", "width"] as const) {
      if (!m[k]) continue;
      const mm = number(m[k], t.bbox);
      if (typeof mm === "string") no(mm);
      else {
        sizes[k] = mm;
        usedTexts.add(m[k]);
      }
    }
    usedTexts.add(m.bar);
    const grade: "T" | "R" = bar[2].toUpperCase() === "R" ? "R" : "T";
    const both = /T\s*[&+]\s*B|B\s*[&+]\s*T/i.test(t.text);
    const base = { dia: Number(bar[3]), grade, text: t.text, bbox: t.bbox, linked: [`found by the AI${m.why ? ` (${m.why})` : ""}`] };
    if (bar[4]) v.sets.push({ ...base, spacing: Number(bar[4]), both_faces: both, length_mm: sizes.length, width_mm: sizes.width, width_from: sizes.width ? "text" : null, stair: false });
    else if (bar[1]) v.counted.push({ ...base, count: Number(bar[1]), faces: both ? 2 : 1, length_mm: sizes.length });
    else {
      no("the note has neither a number of bars nor a spacing");
      continue;
    }
    applied++;
  }

  for (const n of answer.notes) {
    const line = /^N\d+$/.test(n.note) ? task.notes[Number(n.note.slice(1)) - 1] : undefined;
    const rule = RULES.find((r) => r.id === (n.rule as RuleId));
    if (!line || !rule) refused.push(`note ${n.note || "(nothing)"}: there is no such note or rule`);
    else v.note_flags = [...(v.note_flags ?? []), { text: line, rule: rule.id }];
  }
  return { view: v, applied, refused };
};

/** Is the answer good enough to use (services/ai/escalate.ts)? Most of what it points at must exist. */
export const linkProblem = (view: ReadView, task: LinkTask, answer: unknown): string | null => {
  if (!Array.isArray((answer as Record<string, unknown> | null)?.links)) return "no list of links";
  const { applied, refused } = applyLinks(view, task, readLinkAnswer(answer));
  return refused.length > applied ? `${refused.length} of its ${applied + refused.length} links were refused: ${refused[0]}` : null;
};
