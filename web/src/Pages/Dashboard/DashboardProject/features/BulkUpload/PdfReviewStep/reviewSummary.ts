/**
 * Plain-language summary of a PDF takeoff for the review step: totals by
 * element type, a confidence level, the few things that need the user's input,
 * and which sheet notes are information only. Pure functions, no React.
 */

import {
  PdfDraftPage,
  PdfElementType,
  PdfTakeoffBlock,
  PdfTakeoffFileDetail,
} from "src/shared/types/pdfTakeoff";

export interface SheetRef {
  fileName: string;
  pageIndex: number;
  pageNumber: number;
  title: string | null;
}

export const sheetKey = (fileName: string, pageIndex: number) => `${fileName}#${pageIndex}`;

const sheetRef = (file: PdfTakeoffFileDetail, page: PdfDraftPage): SheetRef => ({
  fileName: file.fileName,
  pageIndex: page.pageIndex,
  pageNumber: page.pageNumber,
  title: page.title,
});

// ---------------------------------------------------------------------------
// Totals by element type
// ---------------------------------------------------------------------------

const GROUPS: { label: string; types: PdfElementType[] }[] = [
  { label: "Slabs", types: ["slab"] },
  { label: "Beams", types: ["beam"] },
  { label: "Columns", types: ["column"] },
  { label: "Walls", types: ["wall"] },
  { label: "Foundations", types: ["foundation", "footing", "raft", "pile"] },
];

export interface BreakdownRow {
  label: string;
  count: number;
  volumeM3: number;
}

/** Concrete by element group (counted elements only, typical floors included). */
export const concreteBreakdown = (block: PdfTakeoffBlock): BreakdownRow[] => {
  const counted = block.files.flatMap((f) => f.elements.filter((e) => e.included && !e.needs && e.volumeM3 > 0));
  return GROUPS.map((g) => {
    const rows = counted.filter((e) => g.types.includes(e.elementType));
    return {
      label: g.label,
      count: rows.reduce((n, e) => n + (e.repeat || 1), 0),
      volumeM3: Math.round(rows.reduce((v, e) => v + e.volumeM3, 0) * 100) / 100,
    };
  }).filter((r) => r.count > 0);
};

// ---------------------------------------------------------------------------
// Sheet notes: information vs. something to act on
// ---------------------------------------------------------------------------

const ACTION_RE =
  /could not|failed|not counted|enter (its|a|the)|without a size|mismatch|no scale|counted twice|disagree|not labelled|unreadable|error/i;

/** A sheet warning that is information only (folded away by default). */
export const isInfoNote = (warning: string): boolean => !ACTION_RE.test(warning);

const NOT_OUTLINED_RE = /^Not outlined, add by hand/i;

// ---------------------------------------------------------------------------
// Facts the summary and the confidence level are built from
// ---------------------------------------------------------------------------

export interface ElementRef {
  fileName: string;
  pageIndex: number;
  polygonId: string;
}

/** A measured view whose scale could not be confirmed: the QS types the ratio. */
export interface ScaleViewRef {
  fileName: string;
  pageIndex: number;
  viewId: string;
  label: string;
  /** Ratio the drawing's dimensions suggest, as a hint. */
  impliedRatio: number | null;
  ratioUsed: number | null;
}

/** An element that needs a width and length, with a name the QS can find on the drawing. */
export interface SizeRef extends ElementRef {
  label: string;
  tag: string | null;
}

export interface TakeoffFacts {
  counted: number;
  scaleViews: ScaleViewRef[];
  needsSizeLabelled: SizeRef[];
  needsHeight: ElementRef[];
  needsHeightTypes: PdfElementType[];
  needsSize: ElementRef[];
  aiPlaced: ElementRef[];
  defaults: number;
  lowConfidence: number;
  scaleProblems: SheetRef[];
  scaleUnchecked: SheetRef[];
  aiErrors: number;
  aiWarnings: number;
  aiIssueSheets: SheetRef[];
  actionWarningSheets: SheetRef[];
  notOutlined: number;
  duplicatePlans: number;
  typicalFloors: { title: string; repeat: number }[];
}

const tickedElements = (file: PdfTakeoffFileDetail) =>
  new Set(file.draft.pages.flatMap((p) => p.elements.filter((e) => e.include).map((e) => `${p.pageIndex}#${e.polygonId}`)));

export const takeoffFacts = (block: PdfTakeoffBlock): TakeoffFacts => {
  const f: TakeoffFacts = {
    counted: 0,
    needsHeight: [],
    needsHeightTypes: [],
    needsSize: [],
    scaleViews: [],
    needsSizeLabelled: [],
    aiPlaced: [],
    defaults: 0,
    lowConfidence: 0,
    scaleProblems: [],
    scaleUnchecked: [],
    aiErrors: 0,
    aiWarnings: 0,
    aiIssueSheets: [],
    actionWarningSheets: [],
    notOutlined: 0,
    duplicatePlans: 0,
    typicalFloors: [],
  };
  const heightTypes = new Set<PdfElementType>();
  for (const file of block.files) {
    // elements waiting for a height/size are left out of the totals (included=false), so use the draft's tick
    const ticked = tickedElements(file);
    for (const r of file.elements) {
      const wanted = ticked.has(`${r.pageIndex}#${r.polygonId}`);
      if (r.needs === "height" && wanted) {
        f.needsHeight.push({ fileName: file.fileName, pageIndex: r.pageIndex, polygonId: r.polygonId });
        heightTypes.add(r.elementType);
      } else if (r.needs === "size" && wanted) {
        f.needsSize.push({ fileName: file.fileName, pageIndex: r.pageIndex, polygonId: r.polygonId });
        const page = file.draft.pages.find((p) => p.pageIndex === r.pageIndex);
        f.needsSizeLabelled.push({
          fileName: file.fileName,
          pageIndex: r.pageIndex,
          polygonId: r.polygonId,
          tag: r.tag,
          label: `${r.tag || r.elementType} · sheet ${page?.pageNumber ?? r.pageIndex + 1}`,
        });
      } else if (r.included) {
        f.counted++;
        if (r.dimensionSource === "default") f.defaults++;
        if (r.confidence === "low") f.lowConfidence++;
      }
    }
    for (const w of [...file.warnings, ...file.draft.warnings]) {
      if (/counted once/i.test(w)) f.duplicatePlans++;
    }
    for (const page of file.draft.pages) {
      const ref = sheetRef(file, page);
      const measured = page.elements.some((e) => e.include);
      for (const e of page.elements) {
        if (e.source === "ai-placed") f.aiPlaced.push({ fileName: file.fileName, pageIndex: page.pageIndex, polygonId: e.polygonId });
      }
      const scales = file.pageScales.filter((s) => s.pageIndex === page.pageIndex);
      if (measured && scales.some((s) => s.status === "mismatch" || s.status === "missing")) {
        f.scaleProblems.push(ref);
        for (const s of scales) {
          if ((s.status !== "mismatch" && s.status !== "missing") || !s.viewId) continue;
          const view = page.views.find((v) => v.id === s.viewId);
          f.scaleViews.push({
            fileName: file.fileName,
            pageIndex: page.pageIndex,
            viewId: s.viewId,
            label: `Sheet ${page.pageNumber}${view?.title ? ` · ${view.title}` : ""}`,
            impliedRatio: s.impliedRatio ? Math.round(s.impliedRatio) : null,
            ratioUsed: s.ratioUsed,
          });
        }
      }
      else if (measured && scales.some((s) => s.status === "stated")) f.scaleUnchecked.push(ref);
      const open = (page.reviewIssues ?? []).filter((i) => !i.dismissed);
      f.aiErrors += open.filter((i) => i.severity === "error").length;
      f.aiWarnings += open.filter((i) => i.severity !== "error").length;
      if (open.length) f.aiIssueSheets.push(ref);
      if (page.warnings.some((w) => !isInfoNote(w))) f.actionWarningSheets.push(ref);
      f.notOutlined += page.warnings.filter((w) => NOT_OUTLINED_RE.test(w)).length;
      for (const v of page.views ?? []) {
        if ((v.repeat ?? 1) > 1 && v.measure) f.typicalFloors.push({ title: v.title || `Sheet ${page.pageNumber}`, repeat: v.repeat! });
      }
    }
  }
  f.needsHeightTypes = [...heightTypes];
  return f;
};

/** Sheets that need the user before the numbers can be trusted. */
export const sheetNeedsAction = (file: PdfTakeoffFileDetail, page: PdfDraftPage): boolean => {
  const ticked = new Set(page.elements.filter((e) => e.include).map((e) => e.polygonId));
  const results = file.elements.filter((e) => e.pageIndex === page.pageIndex);
  const scales = file.pageScales.filter((s) => s.pageIndex === page.pageIndex);
  return (
    results.some((e) => !!e.needs && ticked.has(e.polygonId)) ||
    page.elements.some((e) => e.source === "ai-placed") ||
    (page.elements.some((e) => e.include) && scales.some((s) => s.status === "mismatch" || s.status === "missing")) ||
    (page.reviewIssues ?? []).some((i) => !i.dismissed) ||
    page.warnings.some((w) => !isInfoNote(w))
  );
};

// ---------------------------------------------------------------------------
// Confidence
// ---------------------------------------------------------------------------

export type ConfidenceBadge = "high" | "medium" | "low";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const takeoffConfidence = (f: TakeoffFacts): { level: ConfidenceBadge; reasons: string[] } => {
  const low: string[] = [];
  const medium: string[] = [];
  const missing = f.needsHeight.length + f.needsSize.length;
  if (f.scaleProblems.length) low.push(`${plural(f.scaleProblems.length, "sheet")} with a scale that could not be confirmed`);
  if (missing && missing > 0.1 * (f.counted + missing)) low.push(`${plural(missing, "element")} not counted yet (missing height or size)`);
  if (f.aiErrors) low.push(`${plural(f.aiErrors, "possible error")} found by the AI check`);
  if (missing && !low.some((r) => r.includes("not counted"))) medium.push(`${plural(missing, "element")} not counted yet`);
  if (f.aiPlaced.length) medium.push(`${plural(f.aiPlaced.length, "element")} placed by the AI, not yet accepted`);
  if (f.defaults) medium.push(`${plural(f.defaults, "element")} using a default thickness or height`);
  if (f.lowConfidence) medium.push(`${plural(f.lowConfidence, "element")} the AI was unsure about`);
  if (f.scaleUnchecked.length) medium.push(`${plural(f.scaleUnchecked.length, "sheet")} with a scale that was read but not cross-checked`);
  if (f.aiWarnings) medium.push(`${plural(f.aiWarnings, "point")} raised by the AI check`);
  if (low.length) return { level: "low", reasons: [...low, ...medium] };
  if (medium.length) return { level: "medium", reasons: medium };
  return { level: "high", reasons: ["Scales confirmed, all elements sized from the drawings."] };
};

// ---------------------------------------------------------------------------
// Comparison with the engineer's figure
// ---------------------------------------------------------------------------

export type DiffTone = "success" | "warning" | "error";

export const compareFigure = (ours: number, theirs: number | null): { pct: number; tone: DiffTone } | null => {
  if (theirs == null || !(theirs > 0)) return null;
  const pct = ((ours - theirs) / theirs) * 100;
  const a = Math.abs(pct);
  return { pct: Math.round(pct * 10) / 10, tone: a <= 5 ? "success" : a <= 15 ? "warning" : "error" };
};

/** Usual reasons our figure differs from the engineer's, from what the takeoff already knows. */
export const gapReasons = (f: TakeoffFacts): string[] => {
  const out: string[] = [];
  const missing = f.needsHeight.length + f.needsSize.length;
  if (missing) out.push(`${plural(missing, "element")} not counted yet (no height or size on the drawings).`);
  if (f.aiPlaced.length) out.push(`${plural(f.aiPlaced.length, "AI-placed element")} still waiting for accept/reject.`);
  if (f.notOutlined) out.push(`${plural(f.notOutlined, "element")} the AI saw but could not outline (add them in Engineer mode).`);
  if (f.scaleProblems.length) out.push(`${plural(f.scaleProblems.length, "sheet")} with an unconfirmed scale.`);
  if (f.duplicatePlans) out.push(`${plural(f.duplicatePlans, "repeated plan")} counted once.`);
  if (f.typicalFloors.length)
    out.push(`Typical floors repeated: ${f.typicalFloors.map((t) => `${t.title} ×${t.repeat}`).join(", ")}.`);
  out.push("Steel lap/wastage allowances or bars detailed on sheets that were not uploaded.");
  return out;
};

// ---------------------------------------------------------------------------
// One-click edits (return a new block)
// ---------------------------------------------------------------------------

const editElements = (
  block: PdfTakeoffBlock,
  refs: ElementRef[],
  patch: (e: PdfDraftPage["elements"][number]) => PdfDraftPage["elements"][number],
): PdfTakeoffBlock => {
  const keys = new Set(refs.map((r) => `${r.fileName}#${r.pageIndex}#${r.polygonId}`));
  return {
    ...block,
    files: block.files.map((file) => ({
      ...file,
      draft: {
        ...file.draft,
        pages: file.draft.pages.map((page) => ({
          ...page,
          elements: page.elements.map((e) =>
            keys.has(`${file.fileName}#${page.pageIndex}#${e.polygonId}`) ? patch(e) : e,
          ),
        })),
      },
    })),
  };
};

/** Give every column/wall without a height the same storey height. */
export const applyHeight = (block: PdfTakeoffBlock, refs: ElementRef[], heightMm: number): PdfTakeoffBlock =>
  editElements(block, refs, (e) => ({ ...e, heightMm, source: "user" }));

/** Width and length typed for elements the drawing gives no size for. */
export const applySize = (block: PdfTakeoffBlock, refs: ElementRef[], widthMm: number, lengthMm: number): PdfTakeoffBlock =>
  editElements(block, refs, (e) => ({ ...e, widthMm, lengthMm, source: "user" }));

/** Scale typed for one view (1 : ratio). */
export const applyViewScale = (block: PdfTakeoffBlock, ref: ScaleViewRef, ratio: number): PdfTakeoffBlock => ({
  ...block,
  files: block.files.map((file) =>
    file.fileName !== ref.fileName
      ? file
      : {
          ...file,
          draft: {
            ...file.draft,
            pages: file.draft.pages.map((page) =>
              page.pageIndex !== ref.pageIndex
                ? page
                : {
                    ...page,
                    views: page.views.map((v) =>
                      v.id === ref.viewId
                        ? { ...v, scale: { ...v.scale, ratio, source: "user" as const, confidence: "high" as const } }
                        : v,
                    ),
                  },
            ),
          },
        },
  ),
});

/** Accept or reject every AI-placed element (same as the per-sheet buttons). */
export const decideAiPlaced = (block: PdfTakeoffBlock, refs: ElementRef[], accept: boolean): PdfTakeoffBlock =>
  editElements(block, refs, (e) => ({
    ...e,
    source: "user",
    include: accept,
    confidence: accept ? "high" : e.confidence,
  }));
