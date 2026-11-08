/**
 * The drawing set read as a whole. Schedules, levels, section heights and
 * general notes found on any sheet of any uploaded file apply to the plans on
 * every other sheet; a plan drawn twice (same title, same elements) is counted
 * once.
 *
 * Built twice: from the AI sheet passes (to give the view passes the context
 * of the whole set) and from the reviewed drafts (for the calculator, so a
 * recompute after review sees the same context).
 */

import type {
  PdfProjectData,
  PdfSetContext,
  PdfTagDimension,
  PdfTakeoffDraft,
} from "../../models/types/pdfTakeoff";

export interface SetPageInput {
  fileName: string;
  pageIndex: number;
  title: string | null;
  tagDimensions?: PdfTagDimension[];
  projectData?: PdfProjectData;
}

export const normTag = (t: string | null | undefined) => (t || "").toUpperCase().replace(/\s+/g, "");
const normName = (t: string | null | undefined) =>
  (t || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

const emptyNotes = (): PdfProjectData["generalNotes"] => ({
  slabThicknessMm: null,
  footingDepthMm: null,
  foundingDepthMm: null,
  blindingMm: null,
  concreteGrade: null,
  coverMm: null,
  evidence: null,
});

/** Merge what every sheet says into one context. Earlier sheets win on conflicts (and the conflict is reported). */
export const buildSetContext = (pages: SetPageInput[]): PdfSetContext => {
  const warnings: string[] = [];
  const tags = new Map<string, PdfTagDimension>();
  for (const p of pages) {
    for (const t of p.tagDimensions || []) {
      const k = normTag(t.tag);
      if (!k) continue;
      const prev = tags.get(k);
      if (!prev) {
        tags.set(k, { ...t });
        continue;
      }
      // fill gaps from later sheets, keep the first value on conflicts
      const merged: PdfTagDimension = { ...prev };
      for (const f of ["thicknessMm", "depthMm", "widthMm", "heightMm", "count"] as const) {
        const a = prev[f];
        const b = t[f];
        if (a == null && b != null) (merged as any)[f] = b;
        else if (a != null && b != null && Math.abs(a - b) > 1 && f !== "count") {
          warnings.push(`${t.tag}: ${f.replace("Mm", "")} ${a} vs ${b} on different sheets; using ${a}.`);
        }
      }
      if (!merged.elementType && t.elementType) merged.elementType = t.elementType;
      tags.set(k, merged);
    }
  }

  const projectData: PdfProjectData = { levels: [], storeyHeights: [], generalNotes: emptyNotes() };
  const levelNames = new Set<string>();
  const heightKeys = new Set<string>();
  for (const p of pages) {
    const pd = p.projectData;
    if (!pd) continue;
    for (const l of pd.levels || []) {
      const k = normName(l.name);
      if (!k || levelNames.has(k)) continue;
      levelNames.add(k);
      projectData.levels.push(l);
    }
    for (const h of pd.storeyHeights || []) {
      const k = `${h.appliesTo}|${normName(h.fromLevel)}|${normName(h.toLevel)}|${Math.round(h.heightMm)}`;
      if (heightKeys.has(k)) continue;
      heightKeys.add(k);
      projectData.storeyHeights.push(h);
    }
    const g = pd.generalNotes;
    if (g) {
      const out = projectData.generalNotes;
      for (const f of ["slabThicknessMm", "footingDepthMm", "foundingDepthMm", "blindingMm", "coverMm"] as const) {
        const v = g[f];
        if (v == null) continue;
        if (out[f] == null) {
          out[f] = v;
          if (g.evidence && !out.evidence) out.evidence = g.evidence;
        } else if (Math.abs(out[f]! - v) > 1) {
          warnings.push(`General notes disagree on ${f.replace("Mm", "")}: ${out[f]} vs ${v} (${p.fileName} p.${p.pageIndex + 1}); using ${out[f]}.`);
        }
      }
      if (!out.concreteGrade && g.concreteGrade) out.concreteGrade = g.concreteGrade;
    }
  }
  projectData.levels.sort((a, b) => a.elevationMm - b.elevationMm);

  return {
    tagDimensions: Array.from(tags.values()),
    projectData,
    sheets: pages.map((p) => ({ fileName: p.fileName, pageIndex: p.pageIndex, title: p.title })),
    excludedViews: [],
    warnings,
  };
};

/**
 * The one storey height every column/wall in the set can use: only when the
 * set gives a single value (several different heights need the AI or the QS
 * to say which floor a plan is).
 */
export const uniqueStoreyHeight = (
  ctx: PdfSetContext | undefined,
  elementType: string,
): { heightMm: number; evidence: string | null } | null => {
  if (!ctx) return null;
  const applies = ctx.projectData.storeyHeights.filter((h) => h.appliesTo === "all" || h.appliesTo === elementType);
  const values = Array.from(new Set(applies.map((h) => Math.round(h.heightMm))));
  if (values.length === 1) return { heightMm: values[0], evidence: applies[0].evidence };
  return null;
};

/** Context for the calculator, from reviewed drafts (all files of the job). */
export const setContextFromDrafts = (drafts: PdfTakeoffDraft[]): PdfSetContext => {
  const ctx = buildSetContext(
    drafts.flatMap((d) =>
      d.pages.map((p) => ({
        fileName: d.fileName,
        pageIndex: p.pageIndex,
        title: p.title,
        tagDimensions: p.tagDimensions,
        projectData: p.projectData,
      })),
    ),
  );
  ctx.excludedViews = findDuplicateViews(drafts, ctx.warnings);
  return ctx;
};

const countsByType = (draft: PdfTakeoffDraft, pageIndex: number, viewId: string): Record<string, number> => {
  const page = draft.pages.find((p) => p.pageIndex === pageIndex)!;
  const polyView = new Map(page.polygons.map((p) => [p.id, p.viewId]));
  const out: Record<string, number> = {};
  for (const e of page.elements) {
    if (!e.include || e.elementType === "other" || e.elementType === "opening") continue;
    if ((e.viewId ?? polyView.get(e.polygonId)) !== viewId) continue;
    out[e.elementType] = (out[e.elementType] || 0) + 1;
  }
  return out;
};

const similarCounts = (a: Record<string, number>, b: Record<string, number>): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if (keys.size === 0) return false;
  for (const k of keys) {
    const x = a[k] || 0;
    const y = b[k] || 0;
    if (Math.abs(x - y) > Math.max(1, 0.1 * Math.max(x, y))) return false;
  }
  return true;
};

/**
 * Measured plan views that appear on two sheets (same title, element counts
 * within 10%): the later one is not counted. Same title with different
 * content only gets a warning (could be an enlarged part plan).
 */
export const findDuplicateViews = (drafts: PdfTakeoffDraft[], warnings: string[]): PdfSetContext["excludedViews"] => {
  const seen: Array<{ fileName: string; pageIndex: number; pageNumber: number; viewId: string; title: string; counts: Record<string, number> }> = [];
  const excluded: PdfSetContext["excludedViews"] = [];
  for (const d of drafts) {
    for (const p of d.pages) {
      for (const v of p.views || []) {
        const title = normName(v.title);
        if (!title || title.length < 4) continue;
        const counts = countsByType(d, p.pageIndex, v.id);
        if (Object.keys(counts).length === 0) continue;
        const twin = seen.find((s) => s.title === title && !(s.fileName === d.fileName && s.pageIndex === p.pageIndex));
        if (twin && similarCounts(twin.counts, counts)) {
          const reason = `Same plan as "${v.title}" on ${twin.fileName} p.${twin.pageNumber}; counted once.`;
          excluded.push({ fileName: d.fileName, pageIndex: p.pageIndex, viewId: v.id, reason });
          warnings.push(`${d.fileName} p.${p.pageNumber}: ${reason}`);
          continue;
        }
        if (twin) {
          warnings.push(
            `${d.fileName} p.${p.pageNumber}: "${v.title}" also appears on ${twin.fileName} p.${twin.pageNumber} with different elements; check it is not counted twice.`,
          );
        }
        seen.push({ fileName: d.fileName, pageIndex: p.pageIndex, pageNumber: p.pageNumber, viewId: v.id, title, counts });
      }
    }
  }
  return excluded;
};
