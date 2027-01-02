/** The steel engine writes its reasons in English; here they get the reader's language. Bar notes stay as printed. */

import type { TFunction } from "i18next";
import type { SteelRuleId, SteelTakeoff } from "src/shared/types/steel";

const PATTERNS: [RegExp, string, string[]?][] = [
  [/no mark on the plan: (\S+) is the only tie beam with the drawn width/, "onlyTie", ["mark"]],
  [/no mark on the plan: the only type of the schedule with the drawn size/, "onlySize"],
  [/no mark on the plan, and several types of the schedule have this size/, "severalSizes"],
  [/no type of the schedule has the drawn size/, "noTypeSize"],
  [/the mark has no number: (\S+) by the note or the size/, "noNumber", ["mark"]],
  [/no length is given: (\d+)% of the span at each inner support/, "shareInner", ["pct"]],
  [/no length is given: (\d+)% of the span at each outer end/, "shareOuter", ["pct"]],
  [/no length is given: (\d+)% of the span at each cantilever/, "shareCantilever", ["pct"]],
  [/no length is given: (\d+)% of the span at each (?:left|right) end/, "shareEnd", ["pct"]],
  [/the section is measured on its drawing in the schedule/, "drawnSection"],
  [/equal storeys between the printed levels (\S+) and (\S+?)(?=;|$)/, "evenStoreys", ["from", "to"]],
  [/at both ends of the wall/, "wallEnds"],
  [/in both faces/, "bothFaces"],
  [/the spacing is used along the wall and up it/, "wallTies"],
  [/in the schedule, but not marked on a plan/, "notMarked"],
  [/(\d+) bars on each long side, shared by (\d+) inner links: inner link (\d+) × (\d+) mm/, "innerLinksShared", ["n", "links", "a", "b"]],
  [/two schedules give this mark different bars; the first is used/, "twoSchedules"],
  [/cell not understood: (.+)/, "cell", ["cell"]],
  [/the edge of the floor does not close/, "openEdge"],
  [/its panel is not closed by beams/, "openPanel"],
  [/fewer than 3 written dimensions agree with their lines/, "fewDimensions"],
  [/length measured on the drawing/, "measured"],
  [/area measured on the drawing; taken both ways/, "areaBoth"],
  [/area measured on the drawing; bars in one direction/, "areaOne"],
  [/the schedule gives no length: over the (\S+) m of edges of the panel, (\S+) m to each side/, "slabTopEdges", ["m", "reach"]],
  [/(\S+) m² of the (\S+) m² of stairs on the plan/, "stairShare", ["m2", "all"]],
  [/taken as a stair bar because the stair has the same note/, "stairSame"],
  [/(\d+) bars are drawn/, "drawnCount", ["n"]],
  [/length measured on the drawn bar; width from the arrow that crosses it/, "drawnBarWidth"],
  [/length left after the beam beside it/, "pieceLength"],
  [/stepped section: a closed stirrup around each part, (\d+) and (\d+) mm wide and together (\d+) mm deep/, "steppedLinks", ["a", "b", "depth"]],
  [/stepped section: side bars from the drawing's note for broken beams/, "steppedSideNote"],
  [/stepped section: the side bars of a straight beam/, "steppedSideStraight"],
  [/(\d+) slab thicknesses on this plan: the thinnest, (\d+) mm, is used/, "thinnest", ["n", "mm"]],
  [/no length is given: (\S+) m of support and (\S+) m to each side/, "commonLength", ["m", "reach"]],
  [/the schedule does not name common top bars \(C5\) for these two beams/, "commonPair"],
  [/(\d+) bars on each long side: inner link (\d+) × (\d+) mm/, "innerLinkSize", ["n", "a", "b"]],
  [/a tie across the (\d+) mm side/, "tie", ["mm"]],
  [/area measured on the drawing/, "area"],
  [/zones linked by the AI: ([^;]+)/, "zones", ["what"]],
  [/external span/, "external"],
  [/(F1|G1) zone taken as (\d+)% of the span/, "zone", ["zone", "pct"]],
  [/the schedule gives no hangers: (\S+) is used/, "hangers", ["bars"]],
  [/height (\S+) m from the levels (.+?) and (.+?)(?=;|$)/, "height", ["h", "from", "to"]],
  [/width read from the text; its arrow could not be checked/, "textWidth"],
  [/width found by its arrow/, "arrowWidth"],
  [/length measured on the drawn bar/, "drawnBar"],
  [/linked by the AI: (.+)/, "linked", ["what"]],
  [/entered in the review: (.+)/, "entered", ["what"]],
  [/left out in the review/, "leftOut"],
  [/starter bars: length and width are not printed/, "starter"],
  [/stair bars: length and width are not printed on the plan/, "stair"],
  [/this part of the slab \((\S+) m²\) has its own bars and their direction is not printed; the general mesh is not counted here/, "ownBars", ["m2"]],
  [/no length \(L\) printed beside the bar/, "noLength"],
  [/no width found for this bar/, "noWidth"],
  [/the drawn bar could not be found/, "noDrawnBar"],
  [/the length of slab top bars \(C1\) is not given/, "slabTop"],
  [/the length of common top bars \(C5\) is not given/, "common"],
  [/stepped section \(like 120\/250\): the stirrup shape is not known/, "stepped"],
  [/stepped section: the notes give it its own side bars and closed stirrups/, "steppedSide"],
  [/inner stirrups: their size is not given/, "innerStirrups"],
  [/the size of the inner column link is not given/, "innerLink"],
  [/the links of this shape code were not found/, "noShape"],
  [/the levels of this storey were not found/, "noLevels"],
  [/the slab area could not be measured/, "noArea"],
  [/the mesh note gives no top layer/, "noTop"],
  [/the mesh note gives no bottom layer/, "noBottom"],
  [/the plan has different meshes and their areas are not linked yet/, "meshes"],
  [/(\S+) m² of slab has no mesh linked to it/, "meshRest", ["m2"]],
  [/no mesh note was read on this plan/, "noMesh"],
  [/no schedule row (?:with bars )?for this mark/, "noRow"],
  [/the schedule gives no spacing/, "noSpacing"],
  [/the schedule gives no size|no (?:size|depth) in the schedule/, "noSize"],
  [/the schedule gives no number of bars/, "noCount"],
  [/the schedule gives no stirrups/, "noStirrups"],
  [/section or spacing is missing/, "noSection"],
  [/the span could not be measured/, "noSpan"],
  [/depends on which slab thickness is beside the beam/, "slabDepends"],
  [/a dimension is missing or zero|no dimensions were read|not resolved/, "noDimension"],
  [/no bar diameter was read/, "noDia"],
  [/bars drawn in the sections of (.+?) are not taken off; compare them with the plans/, "sections", ["sheet"]],
];

export const reasonText = (reason: string, t: TFunction<"dashboard">): string => {
  const out: string[] = [];
  let rest = reason;
  while (rest) {
    const hit = PATTERNS.map(([re, key, names]) => ({ m: new RegExp(`^(?:${re.source})`).exec(rest), key, names })).find((x) => x.m);
    if (!hit?.m) {
      out.push(rest);
      break;
    }
    const values = Object.fromEntries((hit.names ?? []).map((n, i) => [n, hit.m![i + 1]]));
    out.push(String(t(`bulkUpload.steel.reason.${hit.key}` as never, values as never)));
    rest = rest.slice(hit.m[0].length).replace(/^;\s*/, "");
  }
  return out.join("; ");
};

const FLOORS: [RegExp, string][] = [
  [/^foundations?$/i, "foundation"],
  [/^basement( floor)?$/i, "basement"],
  [/^ground( floor)?$/i, "ground"],
  [/^(first|1st)( floor)?$/i, "first"],
  [/^(second|2nd)( floor)?$/i, "second"],
  [/^(third|3rd)( floor)?$/i, "third"],
  [/^(fourth|4th)( floor)?$/i, "fourth"],
  [/^(fifth|5th)( floor)?$/i, "fifth"],
  [/^typical( floor)?$/i, "typical"],
  [/^roof( floor)?$/i, "roof"],
  [/^columns and axes$/i, "axes"],
];

/** The usual floor names in the reader's language; any other name stays as the drawing has it. */
export const floorText = (floor: string, t: TFunction<"dashboard">): string => {
  const range = /^(.+) to (.+)$/i.exec(floor);
  if (range) return t("bulkUpload.steel.floor.to", { from: floorText(range[1], t), to: floorText(range[2], t) });
  const hit = FLOORS.find(([re]) => re.test(floor.trim()));
  return hit ? String(t(`bulkUpload.steel.floor.${hit[1]}` as never)) : floor;
};

/** "S-102, Roof" → the sheet, and its floor in the reader's language. */
const placeText = (where: string, t: TFunction<"dashboard">) => where.split(", ").map((x) => floorText(x, t)).join(", ");

const valueText = (name: string, value: string, t: TFunction<"dashboard">): string => {
  if (name === "where" || name === "other") return placeText(value, t);
  if (name === "element") return String(t(`bulkUpload.steel.element.${value.replace(/s$/, "").replace(" ", "_")}` as never));
  return name === "what" ? value.split("; ").map((x) => x.replace(/^(.+?: )(.+)$/, (_, mark: string, why: string) => mark + reasonText(why, t))).join("; ") : value;
};

const REMARKS: [RegExp, string, string[]][] = [
  [/^(.+): the sheet says 1:(\S+), but (\d+) written dimensions show it is printed at 1:(\S+?)\. The measured scale is used\.$/, "scale", ["where", "stated", "count", "ratio"]],
  [/^(.+): the sheet says 1:(\S+), but the other sheets show they are printed at 1:(\S+?)\. The measured scale is used\.$/, "scaleSet", ["where", "stated", "ratio"]],
  [/^(.+): the sheet says 1:(\S+), but (\d+) bars with a printed length show it is printed at 1:(\S+?)\. The measured scale is used\.$/, "scaleBars", ["where", "stated", "count", "ratio"]],
  [/^Concrete: (\d+) of (\d+) (.+) members could not be measured and are not in the figure: (.+)\.$/, "concreteMissing", ["count", "of", "element", "what"]],
  [/^The main bars of the (.+) could not be read, so the BOQ keeps its provisional rate for the rest of their steel\.$/, "rateKept", ["element"]],
  [/^(.+): the same plan as on (.+); counted once\.$/, "once", ["where", "other"]],
  [/^(.+): the same beams as on (.+); they are counted there once\.$/, "beamsOnce", ["where", "other"]],
  [/^(.+): this plan stands for (\d+) identical floors, so its bars count \d+ times\.$/, "repeat", ["where", "count"]],
  [/^(.+): please check this note, it may change ".+?": (.+)$/, "note", ["where", "note"]],
  [/^(.+): (.+) has a (\d+) mm slab beside it, linked by the AI, so it has (?:no|\d+ row\(s\) of) side bars\. Please check\.$/, "slabLinked", ["where", "beam", "mm"]],
];

export const remarkText = (remark: string, t: TFunction<"dashboard">): string => {
  for (const [re, key, names] of REMARKS) {
    const m = re.exec(remark);
    if (m) return String(t(`bulkUpload.steel.remark.${key}` as never, Object.fromEntries(names.map((n, i) => [n, valueText(n, m[i + 1], t)])) as never));
  }
  return remark;
};

/** What the software could not read: sheet and plan, what it is, and why. */
export const unreadText = ({ where, what, reason }: SteelTakeoff["unread"][number], t: TFunction<"dashboard">): string => {
  const slab = /^slab (.+)$/.exec(what)?.[1];
  const name = what === "scale" ? t("bulkUpload.review.scaleField") : slab ? `${t("bulkUpload.steel.element.slab")}${slab === "outline" ? "" : ` ${slab}`}` : what;
  return `${placeText(where, t)}, ${name}: ${reasonText(reason, t)}`;
};

/** What a result may say about itself. It is called checked only when the server says so. */
export const claimKey = ({ claim }: SteelTakeoff) => (claim.accurate ? "checked" : claim.unconfirmedRules.length ? "awaiting" : "confirmed");

/** The name of a rule as the steel rules page has it. */
export const ruleTitle = (steel: SteelTakeoff, id: SteelRuleId, language: string): string => {
  const title = [...steel.rulesUsed, ...(steel.assumed ?? []).map((a) => ({ id: a.rule, title: a.title }))].find((r) => r.id === id)?.title;
  return title?.[language.slice(0, 2) as keyof typeof title] ?? title?.en ?? id;
};
