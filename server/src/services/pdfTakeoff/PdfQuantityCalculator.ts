/**
 * Deterministic quantity calculator for the PDF + AI takeoff pipeline.
 *
 * Input: a takeoff draft (geometry from the vector PDF + labels from the AI or
 * the reviewing QS). Output: the same QtoResult shape the DWG pipeline returns,
 * so merging, pricing, export and the Confidence Report keep working.
 *
 * The AI never does arithmetic. Everything here is plain geometry:
 *   paper points -> paper mm -> real mm via the drawing scale (and the print
 *   factor when a sheet was printed at another paper size), shoelace areas from
 *   the extractor, opening deduction by centroid-in-polygon, volumes from
 *   thickness/height, steel from bar schedules and mesh callouts.
 */

import type {
  ConfidenceLevel,
  PdfDraftPage,
  PdfElementResult,
  PdfElementType,
  PdfPageScaleResult,
  PdfReviewElement,
  PdfTakeoffDefaults,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
} from "../../models/types/pdfTakeoff";

export const PT_TO_MM = 25.4 / 72;
export const CONCRETE_DENSITY_KG_M3 = 2400;
export const STEEL_DENSITY_KG_M3 = 7850;
/** Relative difference above which a written dimension disagrees with the stated scale. */
export const SCALE_TOLERANCE = 0.03;

export const DEFAULT_PDF_TAKEOFF_DEFAULTS: PdfTakeoffDefaults = {
  slabThicknessMm: 200,
  storeyHeightMm: 3000,
  beamDepthMm: 500,
  foundationThicknessMm: 500,
};

/** Same defaults as the DWG parser (server/python/dwg_parser/config.py). */
export const DEFAULT_UPLIFT_FACTORS: Record<string, number> = {
  slab: 0.195,
  wall: 0.22,
  beam: 0.27,
  column: 0.3,
  foundation: 0.22,
  footing: 0.22,
  raft: 0.22,
  pile: 0.22,
  default: 0.25,
};

const THICKNESS_TYPES: PdfElementType[] = ["slab", "raft", "footing", "foundation", "beam"];
const HEIGHT_TYPES: PdfElementType[] = ["wall", "column", "pile"];
const CONCRETE_TYPES: PdfElementType[] = [...THICKNESS_TYPES, ...HEIGHT_TYPES];

const BOQ_DESCRIPTIONS: Record<string, string> = {
  slab: "Reinforced concrete in slabs",
  wall: "Reinforced concrete in walls",
  beam: "Reinforced concrete in beams",
  column: "Reinforced concrete in columns",
  foundation: "Reinforced concrete in foundations",
  footing: "Reinforced concrete in foundations",
  raft: "Reinforced concrete in foundations",
  pile: "Reinforced concrete in piles",
};

export interface PdfBoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

export interface PdfQtoResult {
  success: boolean;
  qto: {
    summary: {
      concrete: { volume_m3: number; weight_tonnes: number; area_m2: number };
      steel: { length_m: number; weight_tonnes: number };
    };
  };
  boq: { items: PdfBoqItem[] };
  metadata: Record<string, unknown>;
  error?: string;
}

export interface PdfComputation {
  qtoResult: PdfQtoResult;
  elements: PdfElementResult[];
  pageScales: PdfPageScaleResult[];
  warnings: string[];
}

const round = (v: number, dp = 3): number => {
  const f = Math.pow(10, dp);
  return Math.round(v * f) / f;
};

/** kg per metre of a round bar: pi/4 * d^2 * density. */
export const barKgPerM = (diameterMm: number): number =>
  (Math.PI / 4) * Math.pow(diameterMm / 1000, 2) * STEEL_DENSITY_KG_M3;

/** Ray-casting point-in-polygon test. */
export const pointInPolygon = (pt: number[], poly: number[][]): boolean => {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

const bboxOverlapArea = (a: number[], b: number[]): number => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * Work out the real-world mm per PDF point for a page, cross-checking the stated
 * scale against a written dimension when the AI found one.
 */
export const resolvePageScale = (page: PdfDraftPage): PdfPageScaleResult => {
  const printFactor = page.printScaleFactor && page.printScaleFactor > 0 ? page.printScaleFactor : 1;
  const paperMmPerPt = PT_TO_MM / printFactor;
  const stated = page.scale?.ratio && page.scale.ratio > 0 ? page.scale.ratio : null;

  let implied: number | null = null;
  if (page.scaleCheck) {
    const poly = page.polygons.find((p) => p.id === page.scaleCheck!.polygonId);
    if (poly && page.scaleCheck.dimensionMm > 0) {
      const lenPt =
        page.scaleCheck.edge === "width" ? poly.bbox[2] - poly.bbox[0] : poly.bbox[3] - poly.bbox[1];
      if (lenPt > 0) implied = page.scaleCheck.dimensionMm / (lenPt * paperMmPerPt);
    }
  }

  // A user-entered scale always wins.
  if (stated && page.scale.source === "user") {
    return {
      pageIndex: page.pageIndex,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "verified",
      impliedRatio: implied ? round(implied, 2) : null,
      message: "Scale confirmed by user.",
    };
  }

  if (stated && implied) {
    const diff = Math.abs(implied - stated) / stated;
    if (diff <= SCALE_TOLERANCE) {
      return {
        pageIndex: page.pageIndex,
        ratioUsed: stated,
        mmPerPt: paperMmPerPt * stated,
        status: "verified",
        impliedRatio: round(implied, 2),
        message: `Stated 1:${stated} matches a written dimension (1:${round(implied, 1)}).`,
      };
    }
    return {
      pageIndex: page.pageIndex,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "mismatch",
      impliedRatio: round(implied, 2),
      message:
        `Stated scale 1:${stated} disagrees with a written dimension (implies 1:${round(implied, 1)}). ` +
        `Quantities use 1:${stated}; confirm the scale before relying on them.`,
    };
  }

  if (stated) {
    return {
      pageIndex: page.pageIndex,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "stated",
      impliedRatio: null,
      message: "Scale read from the drawing but not cross-checked against a dimension.",
    };
  }

  if (implied) {
    return {
      pageIndex: page.pageIndex,
      ratioUsed: round(implied, 2),
      mmPerPt: paperMmPerPt * implied,
      status: "from-dimension",
      impliedRatio: round(implied, 2),
      message: `No scale found; derived 1:${round(implied, 1)} from a written dimension.`,
    };
  }

  return {
    pageIndex: page.pageIndex,
    ratioUsed: null,
    mmPerPt: null,
    status: "missing",
    impliedRatio: null,
    message: "No drawing scale found; this sheet cannot be measured. Enter the scale to include it.",
  };
};

const lowerConfidence = (a: ConfidenceLevel, b: ConfidenceLevel): ConfidenceLevel => {
  const order: ConfidenceLevel[] = ["low", "medium", "high"];
  return order[Math.min(order.indexOf(a), order.indexOf(b))];
};

const scaleConfidence = (status: PdfPageScaleResult["status"]): ConfidenceLevel => {
  switch (status) {
    case "verified":
      return "high";
    case "stated":
    case "from-dimension":
      return "medium";
    default:
      return "low";
  }
};

const upliftFor = (elementType: string, upliftMap?: Record<string, number>): number => {
  const map = { ...DEFAULT_UPLIFT_FACTORS, ...(upliftMap || {}) };
  return map[elementType] ?? map.default ?? 0.25;
};

/**
 * Compute quantities for one draft (one PDF file).
 */
export const computePdfTakeoff = (
  draft: PdfTakeoffDraft,
  options: PdfTakeoffOptions = {},
): PdfComputation => {
  const defaults: PdfTakeoffDefaults = { ...DEFAULT_PDF_TAKEOFF_DEFAULTS, ...(options.defaults || {}) };
  const warnings: string[] = [...(draft.warnings || [])];
  const elementResults: PdfElementResult[] = [];
  const pageScales: PdfPageScaleResult[] = [];
  const overlapWarnings: string[] = [];

  let thicknessFromDrawing = 0;
  let thicknessFromUser = 0;
  let thicknessFromDefault = 0;
  let deductionsApplied = 0;
  let scheduleSteelKg = 0;
  let scheduleSteelLengthM = 0;
  const scheduleNotes: string[] = [];
  const meshSteel: Record<string, { kg: number; lengthM: number; notes: string[] }> = {};
  let pagesMeasured = 0;
  let pagesSkipped = 0;

  for (const page of draft.pages) {
    const scale = resolvePageScale(page);
    pageScales.push(scale);
    const pageLabel = `p.${page.pageNumber}`;
    if (scale.message && scale.status !== "verified") warnings.push(`${draft.fileName} ${pageLabel}: ${scale.message}`);
    for (const w of page.warnings || []) warnings.push(`${draft.fileName} ${pageLabel}: ${w}`);

    // Bar schedules don't need a scale.
    for (const row of page.rebarSchedule || []) {
      if (!(row.diameterMm > 0 && row.numberOfBars > 0 && row.lengthMm > 0)) continue;
      const lengthM = (row.numberOfBars * row.lengthMm) / 1000;
      const kg = lengthM * barKgPerM(row.diameterMm);
      scheduleSteelKg += kg;
      scheduleSteelLengthM += lengthM;
      scheduleNotes.push(
        `${row.barMark ? `mark ${row.barMark} ` : ""}${row.numberOfBars}x${row.diameterMm}mm@${row.lengthMm} (${pageLabel})`,
      );
    }

    const hasElements = (page.elements || []).some((e) => e.include && e.elementType !== "other");
    if (!scale.mmPerPt) {
      if (hasElements) {
        pagesSkipped++;
        for (const el of page.elements) {
          if (!el.include || el.elementType === "other") continue;
          elementResults.push({
            pageIndex: page.pageIndex,
            polygonId: el.polygonId,
            elementType: el.elementType,
            tag: el.tag,
            grossAreaM2: 0,
            deductedAreaM2: 0,
            netAreaM2: 0,
            dimensionMm: null,
            dimensionSource: "none",
            volumeM3: 0,
            steelKg: 0,
            confidence: "low",
            included: false,
            note: "Sheet has no scale; not measured.",
          });
        }
      }
      continue;
    }
    if (hasElements) pagesMeasured++;

    const areaFactor = Math.pow(scale.mmPerPt, 2) / 1e6; // pt^2 -> m^2
    const polyById = new Map(page.polygons.map((p) => [p.id, p]));
    const included = (page.elements || []).filter((e) => e.include && polyById.has(e.polygonId));

    // Opening deduction: centroid of opening inside host polygon.
    const hosts = included.filter((e) => CONCRETE_TYPES.includes(e.elementType));
    const deductions = new Map<string, number>(); // host polygonId -> pt^2
    for (const opening of included.filter((e) => e.elementType === "opening")) {
      const op = polyById.get(opening.polygonId)!;
      const candidates = hosts
        .map((h) => ({ h, poly: polyById.get(h.polygonId)! }))
        .filter(({ poly }) => poly.area_pt2 > op.area_pt2 && pointInPolygon(op.centroid, poly.points))
        .sort((a, b) => a.poly.area_pt2 - b.poly.area_pt2); // smallest enclosing host
      if (candidates.length === 0) {
        warnings.push(
          `${draft.fileName} ${pageLabel}: opening ${opening.polygonId} is not inside a labelled element; ignored.`,
        );
        continue;
      }
      const host = candidates[0].h;
      deductions.set(host.polygonId, (deductions.get(host.polygonId) || 0) + op.area_pt2);
      deductionsApplied++;
    }

    // Concrete elements
    const pageResults: PdfElementResult[] = [];
    for (const el of hosts) {
      const poly = polyById.get(el.polygonId)!;
      const gross = poly.area_pt2 * areaFactor;
      const deducted = Math.min(gross, (deductions.get(el.polygonId) || 0) * areaFactor);
      const net = gross - deducted;

      const usesThickness = THICKNESS_TYPES.includes(el.elementType);
      const drawn = usesThickness ? el.thicknessMm : el.heightMm;
      let dimensionMm: number;
      let dimensionSource: PdfElementResult["dimensionSource"];
      if (drawn && drawn > 0) {
        dimensionMm = drawn;
        dimensionSource = el.source === "user" ? "user" : "drawing";
        if (usesThickness) {
          if (el.source === "user") thicknessFromUser++;
          else thicknessFromDrawing++;
        }
      } else {
        dimensionMm =
          el.elementType === "slab"
            ? defaults.slabThicknessMm
            : el.elementType === "beam"
              ? defaults.beamDepthMm
              : usesThickness
                ? defaults.foundationThicknessMm
                : defaults.storeyHeightMm;
        dimensionSource = "default";
        if (usesThickness) thicknessFromDefault++;
      }

      let confidence = lowerConfidence(el.source === "user" ? "high" : el.confidence, scaleConfidence(scale.status));
      if (dimensionSource === "default") confidence = lowerConfidence(confidence, "low");

      pageResults.push({
        pageIndex: page.pageIndex,
        polygonId: el.polygonId,
        elementType: el.elementType,
        tag: el.tag,
        grossAreaM2: round(gross),
        deductedAreaM2: round(deducted),
        netAreaM2: round(net),
        dimensionMm,
        dimensionSource,
        volumeM3: round(net * (dimensionMm / 1000)),
        steelKg: 0,
        confidence,
        included: true,
      });
    }

    // Mesh reinforcement callouts (estimated; uplift for laps/chairs/waste)
    for (const mesh of page.meshReinforcement || []) {
      const res = pageResults.find((r) => r.polygonId === mesh.polygonId);
      if (!res || !(mesh.diameterMm > 0 && mesh.spacingMm > 0)) continue;
      const layers = Math.max(1, Math.min(2, Math.round(mesh.layers || 1)));
      const directions = Math.max(1, Math.min(2, Math.round(mesh.directions || 1)));
      const lengthM = res.netAreaM2 * (1000 / mesh.spacingMm) * layers * directions;
      const kg = lengthM * barKgPerM(mesh.diameterMm) * (1 + upliftFor(res.elementType, options.upliftMap));
      res.steelKg = round(res.steelKg + kg, 2);
      const bucket = (meshSteel[res.elementType] ||= { kg: 0, lengthM: 0, notes: [] });
      bucket.kg += kg;
      bucket.lengthM += lengthM;
      bucket.notes.push(
        `${res.tag || res.polygonId}: ${mesh.diameterMm}mm@${mesh.spacingMm} x${layers} layer x${directions} way (${pageLabel})`,
      );
    }

    // Overlap warnings between different concrete element types on the same sheet
    for (let i = 0; i < hosts.length; i++) {
      for (let j = i + 1; j < hosts.length; j++) {
        const a = hosts[i];
        const b = hosts[j];
        if (a.elementType === b.elementType) continue;
        const pa = polyById.get(a.polygonId)!;
        const pb = polyById.get(b.polygonId)!;
        const ov = bboxOverlapArea(pa.bbox, pb.bbox);
        if (ov > 0.5 * Math.min(pa.area_pt2, pb.area_pt2)) {
          overlapWarnings.push(
            `${pageLabel}: ${a.elementType} ${a.tag || a.polygonId} overlaps ${b.elementType} ${b.tag || b.polygonId} — check for double counting`,
          );
        }
      }
    }

    elementResults.push(...pageResults);
  }

  // ---- Summaries and BOQ ----
  const measured = elementResults.filter((r) => r.included);
  const byType = new Map<string, PdfElementResult[]>();
  for (const r of measured) {
    const key = BOQ_DESCRIPTIONS[r.elementType] || r.elementType;
    if (!byType.has(key)) byType.set(key, []);
    byType.get(key)!.push(r);
  }

  const items: PdfBoqItem[] = [];
  let n = 1;
  let totalVolume = 0;
  let totalPlanArea = 0;
  for (const [description, rows] of byType) {
    const volume = rows.reduce((s, r) => s + r.volumeM3, 0);
    if (volume <= 0) continue;
    totalVolume += volume;
    totalPlanArea += rows.reduce((s, r) => s + r.netAreaM2, 0);
    const low = rows.filter((r) => r.confidence === "low").length;
    const dims = Array.from(new Set(rows.map((r) => r.dimensionMm))).join("/");
    const tags = Array.from(new Set(rows.map((r) => r.tag).filter(Boolean))).join(", ");
    items.push({
      item_no: `C-${n++}`,
      description,
      quantity: round(volume, 2),
      unit: "m³",
      notes:
        `${rows.length} element(s)${tags ? ` [${tags}]` : ""}, net plan area ${round(
          rows.reduce((s, r) => s + r.netAreaM2, 0),
          2,
        )} m², ${dims} mm` + (low ? `; ${low} low-confidence — review` : "") + " (AI PDF takeoff)",
    });
  }

  let steelKg = scheduleSteelKg;
  let steelLengthM = scheduleSteelLengthM;
  if (scheduleSteelKg > 0) {
    items.push({
      item_no: `S-${n++}`,
      description: "Reinforcement steel bars (from bar schedules)",
      quantity: round(scheduleSteelKg / 1000, 3),
      unit: "tonnes",
      notes: `${scheduleNotes.slice(0, 6).join("; ")}${scheduleNotes.length > 6 ? "; …" : ""}`.slice(0, 200),
    });
  }
  for (const [elementType, bucket] of Object.entries(meshSteel)) {
    steelKg += bucket.kg;
    steelLengthM += bucket.lengthM;
    items.push({
      item_no: `S-${n++}`,
      description: `Reinforcement steel in ${elementType}s (estimated from callouts)`,
      quantity: round(bucket.kg / 1000, 3),
      unit: "tonnes",
      notes: `Incl. ${round(upliftFor(elementType, options.upliftMap) * 100, 1)}% uplift; ${bucket.notes
        .slice(0, 4)
        .join("; ")}`.slice(0, 200),
    });
  }

  // Overall scale confidence = worst scale among sheets that carry elements.
  const pagesWithElements = new Set(
    draft.pages.filter((p) => p.elements.some((e) => e.include && e.elementType !== "other")).map((p) => p.pageIndex),
  );
  const worstScale = pageScales
    .filter((s) => pagesWithElements.has(s.pageIndex))
    .reduce<ConfidenceLevel>((acc, s) => lowerConfidence(acc, scaleConfidence(s.status)), "high");
  const aiElements = measured.filter((r) => {
    const page = draft.pages.find((p) => p.pageIndex === r.pageIndex);
    return page?.elements.find((e: PdfReviewElement) => e.polygonId === r.polygonId)?.source !== "user";
  }).length;

  return {
    qtoResult: {
      success: true,
      qto: {
        summary: {
          concrete: {
            volume_m3: round(totalVolume, 2),
            weight_tonnes: round((totalVolume * CONCRETE_DENSITY_KG_M3) / 1000, 2),
            area_m2: round(totalPlanArea, 2),
          },
          steel: {
            length_m: round(steelLengthM, 2),
            weight_tonnes: round(steelKg / 1000, 3),
          },
        },
      },
      boq: { items },
      metadata: {
        source: "pdf-ai",
        unit_confidence: worstScale,
        thickness_from_layer_name: thicknessFromDrawing, // shown as "from drawing" for PDFs
        thickness_from_user_override: thicknessFromUser,
        thickness_from_default: thicknessFromDefault,
        diameter_from_layer_name: 0,
        diameter_from_user_override: 0,
        diameter_from_default_16mm: 0,
        reclassified_count: 0,
        reclassified_elements: [],
        deductions_applied: deductionsApplied,
        overlap_warnings: overlapWarnings,
        text_annotations_found: [],
        text_steel_pending_review: null,
        user_mapped_layers: measured.length - aiElements,
        auto_detected_layers: aiElements,
        pdf_takeoff: {
          model: draft.model,
          pages_measured: pagesMeasured,
          pages_skipped: pagesSkipped,
          low_confidence_elements: measured.filter((r) => r.confidence === "low").length,
          page_scales: pageScales,
          warnings,
        },
      },
    },
    elements: elementResults,
    pageScales,
    warnings,
  };
};
