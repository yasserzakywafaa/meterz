import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ConfidenceLevel,
  HEIGHT_ELEMENT_TYPES,
  PDF_ELEMENT_TYPE_OPTIONS,
  PdfDraftPage,
  PdfElementResult,
  PdfElementType,
  PdfPageScaleResult,
  PdfReviewElement,
  THICKNESS_ELEMENT_TYPES,
} from "src/shared/types/pdfTakeoff";
import { isInfoNote } from "./reviewSummary";
import { AREA_UNIT, formatLength, LENGTH_UNIT, parseLength, toArea, toVolume, UnitSystem, VOLUME_UNIT } from "./lengths";

const TYPE_COLORS: Record<PdfElementType, string> = {
  slab: "#1e88e5",
  wall: "#8e24aa",
  beam: "#00897b",
  column: "#e53935",
  foundation: "#6d4c41",
  footing: "#6d4c41",
  raft: "#6d4c41",
  pile: "#5e35b1",
  opening: "#fb8c00",
  other: "#9e9e9e",
};

const CONFIDENCE_COLOR: Record<ConfidenceLevel, "success" | "warning" | "error"> = {
  high: "success",
  medium: "warning",
  low: "error",
};

const SCALE_STATUS: Record<PdfPageScaleResult["status"], { label: string; color: "success" | "warning" | "error" | "info" }> = {
  verified: { label: "Scale verified", color: "success" },
  stated: { label: "Scale not cross-checked", color: "warning" },
  "from-dimension": { label: "Scale from dimension", color: "info" },
  mismatch: { label: "Scale mismatch", color: "error" },
  missing: { label: "No scale", color: "error" },
};

interface PdfSheetReviewProps {
  fileName: string;
  page: PdfDraftPage;
  preview?: string;
  results: PdfElementResult[];
  /** Scale result per measured view of this sheet. */
  scaleResults: PdfPageScaleResult[];
  disabled: boolean;
  /** Units the QS sees and types (stored values are always mm). */
  unitSystem?: UnitSystem;
  onChange: (update: (page: PdfDraftPage) => PdfDraftPage) => void;
  /** Collapsed sheets show only their header. */
  expanded?: boolean;
  onToggle?: () => void;
  /** Header chips: what needs action on this sheet. */
  needsAction?: boolean;
}

const numOrNull = (v: string): number | null => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * A length cell: shows mm or feet-inches and accepts either ("1'-6\"", "450").
 * Commits on blur / Enter so half-typed values don't trigger a reparse.
 */
const LengthField = ({
  value,
  system,
  placeholder,
  error,
  helperText,
  disabled,
  onCommit,
}: {
  value: number | null | undefined;
  system: UnitSystem;
  placeholder?: string;
  error?: boolean;
  helperText?: string;
  disabled: boolean;
  onCommit: (mm: number | null) => void;
}) => {
  const [text, setText] = useState(formatLength(value, system));
  useEffect(() => setText(formatLength(value, system)), [value, system]);
  const commit = () => {
    const mm = text.trim() ? parseLength(text, system) : null;
    if (text.trim() && mm == null) {
      setText(formatLength(value, system));
      return;
    }
    if (mm !== (value ?? null)) onCommit(mm);
  };
  return (
    <TextField
      size="small"
      variant="standard"
      sx={{ "& .MuiInputBase-input": { py: 0.25, fontSize: 13 } }}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      error={error}
      helperText={helperText}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      slotProps={{ htmlInput: { style: { width: system === "imperial" ? 58 : 52 } } }}
    />
  );
};

type DrawMode = "none" | "rect" | "line";

const PdfSheetReview = ({
  fileName,
  page,
  preview,
  results,
  scaleResults,
  disabled,
  unitSystem = "metric",
  onChange,
  expanded = true,
  onToggle,
  needsAction = false,
}: PdfSheetReviewProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [fitToElements, setFitToElements] = useState(true);
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const [drag, setDrag] = useState<{ a: number[]; b: number[] } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sys = unitSystem;
  const fmtLen = (mm: number | null | undefined) => (mm == null ? "" : formatLength(mm, sys));

  const elementById = useMemo(
    () => new Map(page.elements.map((e) => [e.polygonId, e])),
    [page.elements],
  );
  const resultById = useMemo(
    () => new Map(results.map((r) => [r.polygonId, r])),
    [results],
  );

  const updateElement = (polygonId: string, patch: Partial<PdfReviewElement>) => {
    onChange((p) => ({
      ...p,
      elements: p.elements.map((e) =>
        e.polygonId === polygonId ? { ...e, ...patch, source: "user" } : e,
      ),
    }));
  };

  // Best guess for a shape the reviewer adds: small & squarish -> column,
  // long & thin -> wall, otherwise slab. The reviewer can change it.
  const guessType = (poly: { kind?: string; bbox: number[]; area_pt2: number }): PdfElementType => {
    if (poly.kind === "line") return "beam";
    const w = poly.bbox[2] - poly.bbox[0];
    const h = poly.bbox[3] - poly.bbox[1];
    const aspect = Math.max(w, h) / Math.max(1e-6, Math.min(w, h));
    const largest = Math.max(1, ...page.polygons.map((p) => p.area_pt2));
    if (aspect >= 6) return "wall";
    if (aspect <= 2 && poly.area_pt2 < largest * 0.02) return "column";
    return "slab";
  };
  const guessElementType = (polygonId: string): PdfElementType => {
    const poly = page.polygons.find((p) => p.id === polygonId);
    return poly ? guessType(poly) : "slab";
  };

  // ---- Drawing elements the drawing has no outline for ----
  const toPt = (e: React.MouseEvent<SVGSVGElement>): number[] | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [p.x, p.y];
  };
  const finishDrawing = (a: number[], b: number[]) => {
    const n = page.polygons.filter((p) => p.origin === "user").length + 1;
    const id = `p${page.pageNumber}-U${n}-${Date.now().toString(36).slice(-4)}`;
    const label = `U${n}`;
    const isLine = drawMode === "line";
    const points = isLine ? [a, b] : [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
    const bbox = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const size = isLine ? Math.hypot(b[0] - a[0], b[1] - a[1]) : (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
    if (size < (isLine ? 3 : 9)) return;
    const centroid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const view = (page.views ?? []).find(
      (v) => centroid[0] >= v.bbox[0] && centroid[0] <= v.bbox[2] && centroid[1] >= v.bbox[1] && centroid[1] <= v.bbox[3],
    );
    const poly = {
      id,
      label,
      points,
      area_pt2: isLine ? 0 : size,
      bbox,
      centroid,
      layer: null,
      viewId: view?.id ?? null,
      origin: "user" as const,
      ...(isLine ? { kind: "line" as const, lengthPt: size } : {}),
    };
    onChange((p) => ({
      ...p,
      polygons: [...p.polygons, poly],
      elements: [
        ...p.elements,
        {
          polygonId: id,
          viewId: poly.viewId,
          elementType: guessType(poly),
          tag: null,
          thicknessMm: null,
          heightMm: null,
          confidence: "high",
          evidence: "Drawn by reviewer",
          include: true,
          source: "user",
        },
      ],
    }));
    setSelected(id);
  };
  const removeUserShape = (polygonId: string) =>
    onChange((p) => ({
      ...p,
      polygons: p.polygons.filter((x) => x.id !== polygonId),
      elements: p.elements.filter((e) => e.polygonId !== polygonId),
    }));

  // ---- AI suggestions: accept (becomes a reviewed row) or reject ----
  const placedIds = page.elements.filter((e) => e.source === "ai-placed").map((e) => e.polygonId);
  const decide = (ids: string[], accept: boolean) =>
    onChange((p) => ({
      ...p,
      elements: p.elements.map((e) =>
        ids.includes(e.polygonId) ? { ...e, source: "user", include: accept, confidence: accept ? "high" : e.confidence } : e,
      ),
    }));
  const actionWarnings = page.warnings.filter((w) => !isInfoNote(w));
  const infoNotes = page.warnings.filter(isInfoNote);
  const countedHere = results.filter((r) => r.included && !r.needs).length;
  const volumeHere = results.reduce((v, r) => v + (r.included && !r.needs ? r.volumeM3 : 0), 0);
  const needsHere = results.filter((r) => !!r.needs && elementById.get(r.polygonId)?.include).length;
  const openIssues = (page.reviewIssues ?? []).filter((i) => !i.dismissed).length;
  const scaleProblem =
    page.elements.some((e) => e.include) && scaleResults.some((r) => r.status === "mismatch" || r.status === "missing");
  const highConfidenceAi = page.elements
    .filter((e) => e.source === "ai" && e.confidence === "high" && e.include)
    .map((e) => e.polygonId);
  const setIssueDismissed = (index: number, dismissed: boolean) =>
    onChange((p) => ({
      ...p,
      reviewIssues: (p.reviewIssues ?? []).map((i, k) => (k === index ? { ...i, dismissed } : i)),
    }));

  // Clicking an outline the AI did not label adds it as a new element.
  const handlePolygonClick = (polygonId: string) => {
    if (disabled || drawMode !== "none") return;
    setSelected(polygonId);
    if (!elementById.has(polygonId)) {
      onChange((p) => ({
        ...p,
        elements: [
          ...p.elements,
          {
            polygonId,
            viewId: page.polygons.find((p) => p.id === polygonId)?.viewId ?? null,
            elementType: guessElementType(polygonId),
            tag: null,
            thicknessMm: null,
            heightMm: null,
            confidence: "high",
            evidence: "Added by reviewer",
            include: true,
            source: "user",
          },
        ],
      }));
    }
  };

  const setViewScale = (viewId: string, value: string) => {
    onChange((p) => ({
      ...p,
      views: p.views.map((v) =>
        v.id === viewId
          ? { ...v, scale: { ...v.scale, ratio: numOrNull(value), source: "user", confidence: "high" } }
          : v,
      ),
    }));
  };

  const polygonsById = new Map(page.polygons.map((p) => [p.id, p]));
  const labelOf = (id: string) => polygonsById.get(id)?.label ?? id;
  const views = page.views ?? [];
  const viewOfElement = (el: PdfReviewElement) => el.viewId ?? polygonsById.get(el.polygonId)?.viewId ?? null;
  const elementViewIds = new Set(page.elements.filter((e) => e.include).map(viewOfElement));
  // Views that matter for the takeoff: measured plans, or any view with elements.
  const activeViews = views.filter((v) => v.measure || elementViewIds.has(v.id));
  const otherViews = views.filter((v) => !activeViews.includes(v));
  const viewTitle = (id: string | null) => {
    const v = views.find((x) => x.id === id);
    return v ? v.title || v.id : "";
  };
  const showViewColumn = activeViews.length > 1;

  // Zoom to the views being measured (most sheets are mostly paper).
  const viewBox = (() => {
    const full = `0 0 ${page.widthPt} ${page.heightPt}`;
    const boxes = activeViews.length
      ? activeViews.map((v) => v.bbox)
      : page.polygons.map((p) => p.bbox);
    if (!fitToElements || boxes.length === 0) return full;
    const xs = boxes.flatMap((b) => [b[0], b[2]]);
    const ys = boxes.flatMap((b) => [b[1], b[3]]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const margin = Math.max(x1 - x0, y1 - y0) * 0.08 + 10;
    const x = Math.max(0, x0 - margin);
    const y = Math.max(0, y0 - margin);
    const w = Math.min(page.widthPt, x1 + margin) - x;
    const h = Math.min(page.heightPt, y1 + margin) - y;
    return w > 0 && h > 0 ? `${x} ${y} ${w} ${h}` : full;
  })();
  const fieldSx = { "& .MuiInputBase-input": { py: 0.25, fontSize: 13 } };

  return (
    <Paper variant="outlined" sx={{ p: expanded ? 2.5 : 1.5, px: 2.5, mb: expanded ? 3 : 1.5 }} id={`sheet-${fileName}#${page.pageIndex}`}>
      {/* Header (click to open / close the sheet) */}
      <Box
        sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: expanded ? 1.5 : 0, cursor: onToggle ? "pointer" : undefined }}
        onClick={onToggle}
        role={onToggle ? "button" : undefined}
        aria-expanded={onToggle ? expanded : undefined}
      >
        {onToggle && (
          <Typography component="span" sx={{ width: 16, color: "text.secondary", fontSize: 12 }} aria-hidden>
            {expanded ? "▼" : "▶"}
          </Typography>
        )}
        <Typography variant="subtitle1" sx={{ fontWeight: 600, mr: "auto" }}>
          {fileName} · Sheet {page.pageNumber}
          {page.title ? ` — ${page.title}` : ""}
        </Typography>
        {!expanded && (
          <>
            <Typography variant="caption" color="text.secondary">
              {countedHere} element(s) · {toVolume(volumeHere, sys).toFixed(1)} {VOLUME_UNIT[sys]}
            </Typography>
            {needsHere > 0 && <Chip size="small" color="error" variant="outlined" label={`${needsHere} not counted`} />}
            {placedIds.length > 0 && <Chip size="small" color="info" variant="outlined" label={`${placedIds.length} AI-placed`} />}
            {openIssues > 0 && <Chip size="small" color="warning" variant="outlined" label={`${openIssues} AI check`} />}
            {scaleProblem && <Chip size="small" color="error" variant="outlined" label="scale" />}
            {needsAction && needsHere + placedIds.length + openIssues === 0 && !scaleProblem && (
              <Chip size="small" color="warning" variant="outlined" label="check notes" />
            )}
          </>
        )}
        <Chip size="small" label={page.sheetType} variant="outlined" />
      </Box>
      {expanded && (
      <>
      {/* Views on this sheet, each with its own scale */}
      {activeViews.map((v) => {
        const sr = scaleResults.find((s) => s.viewId === v.id);
        const status = sr ? SCALE_STATUS[sr.status] : null;
        return (
          <Box key={v.id} sx={{ mb: 1 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mr: "auto" }}>
                {v.title || `View ${v.id}`}
              </Typography>
              <Chip size="small" label={v.kind} variant="outlined" />
              {status && <Chip size="small" color={status.color} label={status.label} />}
              <Typography variant="body2">Scale 1 :</Typography>
              <TextField
                size="small"
                type="number"
                value={v.scale.ratio ?? ""}
                onChange={(e) => setViewScale(v.id, e.target.value)}
                disabled={disabled}
                slotProps={{ htmlInput: { min: 1, style: { width: 64 } } }}
              />
            </Box>
            {sr?.message && sr.status !== "verified" && (
              <Alert severity={sr.status === "stated" ? "warning" : "error"} sx={{ mt: 0.75 }}>
                {sr.message}
              </Alert>
            )}
          </Box>
        );
      })}
      {otherViews.length > 0 && (
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1.5 }}>
          Not measured (would double count):{" "}
          {otherViews
            .map((v) => `${v.title || v.id} (${v.kind}${v.scale.ratio ? `, 1:${v.scale.ratio}` : ""})`)
            .join(" · ")}
        </Typography>
      )}
      {page.printScaleFactor && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          This sheet was printed at a different paper size than its title block states; lengths are
          corrected by ×{page.printScaleFactor}.
        </Alert>
      )}
      {actionWarnings.map((w, i) => (
        <Alert key={i} severity="warning" sx={{ mb: 1 }}>
          {w}
        </Alert>
      ))}
      {infoNotes.length > 0 && (
        <Box sx={{ mb: 1 }}>
          <Typography
            variant="caption"
            color="primary"
            sx={{ cursor: "pointer" }}
            onClick={() => setShowNotes((v) => !v)}
          >
            {showNotes ? "Hide" : "Show"} {infoNotes.length} note{infoNotes.length === 1 ? "" : "s"}
          </Typography>
          {showNotes && (
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5, color: "text.secondary" }}>
              {infoNotes.map((w, i) => (
                <li key={i}>
                  <Typography variant="caption">{w}</Typography>
                </li>
              ))}
            </Box>
          )}
        </Box>
      )}
      {(page.reviewIssues ?? []).map((issue, i) => (
        <Alert
          key={`ri${i}`}
          severity={issue.dismissed ? "success" : issue.severity === "error" ? "error" : "warning"}
          sx={{ mb: 1, opacity: issue.dismissed ? 0.6 : 1 }}
          action={
            <Button size="small" color="inherit" disabled={disabled} onClick={() => setIssueDismissed(i, !issue.dismissed)}>
              {issue.dismissed ? "Undo" : "Dismiss"}
            </Button>
          }
          onClick={() => issue.polygonId && setSelected(issue.polygonId)}
        >
          AI check{issue.polygonId ? ` (#${labelOf(issue.polygonId)})` : ""}: {issue.message}
        </Alert>
      ))}
      {(placedIds.length > 0 || highConfidenceAi.length > 0) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
          {highConfidenceAi.length > 0 && (
            <Button size="small" variant="outlined" disabled={disabled} onClick={() => decide(highConfidenceAi, true)}>
              Accept {highConfidenceAi.length} high-confidence AI row(s)
            </Button>
          )}
          {placedIds.length > 0 && (
            <>
              <Button size="small" variant="outlined" disabled={disabled} onClick={() => decide(placedIds, true)}>
                Accept {placedIds.length} AI-placed
              </Button>
              <Button size="small" variant="outlined" color="error" disabled={disabled} onClick={() => decide(placedIds, false)}>
                Reject AI-placed
              </Button>
            </>
          )}
        </Box>
      )}

      <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", lg: "row" } }}>
        {/* Sheet preview with outlines */}
        {preview && (
          <Box sx={{ flex: "1 1 40%", minWidth: 0, alignSelf: "flex-start" }}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "#fff",
              lineHeight: 0,
            }}
          >
            <svg
              ref={svgRef}
              viewBox={viewBox}
              style={{ width: "100%", maxHeight: 560, display: "block", cursor: drawMode !== "none" ? "crosshair" : undefined }}
              role="img"
              aria-label={`Sheet ${page.pageNumber}`}
              onMouseDown={(e) => {
                if (disabled || drawMode === "none") return;
                const p = toPt(e);
                if (p) setDrag({ a: p, b: p });
              }}
              onMouseMove={(e) => {
                if (!drag) return;
                const p = toPt(e);
                if (p) setDrag({ ...drag, b: p });
              }}
              onMouseUp={() => {
                if (drag) finishDrawing(drag.a, drag.b);
                setDrag(null);
              }}
              onMouseLeave={() => setDrag(null)}
            >
              <image
                href={preview}
                x={0}
                y={0}
                width={page.widthPt}
                height={page.heightPt}
                preserveAspectRatio="none"
              />
              {views.map((v) => {
                const active = activeViews.includes(v);
                return (
                  <g key={`view-${v.id}`} pointerEvents="none">
                    <rect
                      x={v.bbox[0]}
                      y={v.bbox[1]}
                      width={v.bbox[2] - v.bbox[0]}
                      height={v.bbox[3] - v.bbox[1]}
                      fill="none"
                      stroke={active ? "#1565c0" : "#9e9e9e"}
                      strokeWidth={1}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                );
              })}
              {page.polygons.map((poly) => {
                const el = elementById.get(poly.id);
                const active = el && el.include && el.elementType !== "other";
                const color = active ? TYPE_COLORS[el!.elementType] : "#9e9e9e";
                const isSel = selected === poly.id;
                // AI-placed and not yet accepted: dashed outline
                const suggested = el?.source === "ai-placed";
                if (poly.kind === "line") {
                  // Dashed run (beam / strip footing): a wide invisible stroke makes it clickable.
                  const [[x1, y1], [x2, y2]] = poly.points;
                  return (
                    <g
                      key={poly.id}
                      style={{ cursor: disabled ? "default" : "pointer" }}
                      onClick={() => handlePolygonClick(poly.id)}
                    >
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={10} vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={active ? color : "#64b5f6"}
                        strokeWidth={isSel ? 4 : active ? 3 : 1}
                        strokeOpacity={active || isSel ? 0.9 : 0.6}
                        strokeDasharray={active && !suggested ? undefined : "4 3"}
                        vectorEffect="non-scaling-stroke"
                        pointerEvents="none"
                      />
                      <title>
                        {poly.label}
                        {el ? ` · ${el.elementType}${el.tag ? ` ${el.tag}` : ""}` : " · dashed line, click to add as beam/footing"}
                      </title>
                    </g>
                  );
                }
                return (
                  <polygon
                    key={poly.id}
                    points={poly.points.map((p) => p.join(",")).join(" ")}
                    fill={active ? color : "transparent"}
                    fillOpacity={isSel ? 0.45 : active ? 0.2 : 0}
                    stroke={color}
                    strokeWidth={isSel ? 2.5 : active ? 1.2 : 0.6}
                    strokeDasharray={active && !suggested ? undefined : "3 2"}
                    vectorEffect="non-scaling-stroke"
                    style={{ cursor: disabled ? "default" : "pointer", pointerEvents: "all" }}
                    onClick={() => handlePolygonClick(poly.id)}
                  >
                    <title>
                      #{poly.label}
                      {el ? ` · ${el.elementType}${el.tag ? ` ${el.tag}` : ""}` : " · click to add"}
                    </title>
                  </polygon>
                );
              })}
              {drag && (
                drawMode === "line" ? (
                  <line x1={drag.a[0]} y1={drag.a[1]} x2={drag.b[0]} y2={drag.b[1]} stroke="#d81b60" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                ) : (
                  <rect
                    x={Math.min(drag.a[0], drag.b[0])}
                    y={Math.min(drag.a[1], drag.b[1])}
                    width={Math.abs(drag.b[0] - drag.a[0])}
                    height={Math.abs(drag.b[1] - drag.a[1])}
                    fill="#d81b60"
                    fillOpacity={0.15}
                    stroke="#d81b60"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                )
              )}
            </svg>
          </Box>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 0.5, gap: 1, flexWrap: "wrap" }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={drawMode}
              disabled={disabled}
              onChange={(_, v) => setDrawMode((v as DrawMode) ?? "none")}
            >
              <ToggleButton value="none" sx={{ py: 0.25, fontSize: 12 }}>Select</ToggleButton>
              <ToggleButton value="rect" sx={{ py: 0.25, fontSize: 12 }}>Draw area</ToggleButton>
              <ToggleButton value="line" sx={{ py: 0.25, fontSize: 12 }}>Draw line</ToggleButton>
            </ToggleButtonGroup>
            <Typography variant="caption" color="text.secondary">
              Coloured = measured · dashed = AI-placed or not used (click to add)
            </Typography>
            <Typography
              variant="caption"
              color="primary"
              sx={{ cursor: "pointer" }}
              onClick={() => setFitToElements((v) => !v)}
            >
              {fitToElements ? "Show whole sheet" : "Zoom to elements"}
            </Typography>
          </Box>
          </Box>
        )}

        {/* Elements table */}
        <Box sx={{ flex: "1 1 60%", minWidth: 0 }}>
          {page.elements.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No structural elements were identified on this sheet.
              {preview ? " Click an outline on the drawing, or use Draw area / Draw line, to add one." : ""}
            </Typography>
          ) : (
            <TableContainer sx={{ maxHeight: 520 }}>
              <Table size="small" stickyHeader sx={{ "& td, & th": { px: 0.75 } }}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell sx={{ fontWeight: 600 }}>#</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Type</TableCell>
                    {showViewColumn && <TableCell sx={{ fontWeight: 600 }}>View</TableCell>}
                    <TableCell sx={{ fontWeight: 600 }}>Tag</TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                      <Tooltip title={`Slab/raft/footing thickness or beam depth (${LENGTH_UNIT[sys]}${sys === "imperial" ? ', e.g. 8" or 1\'-6"' : ""})`}>
                        <span>Thk ({LENGTH_UNIT[sys]})</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                      <Tooltip title={`Wall/column/pile height (${LENGTH_UNIT[sys]})`}>
                        <span>Ht ({LENGTH_UNIT[sys]})</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                      <Tooltip title={`Width of a beam/strip footing/wall on a line, or footprint W × L of an AI-placed element (${LENGTH_UNIT[sys]})`}>
                        <span>W ({LENGTH_UNIT[sys]})</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }} align="right">Net {AREA_UNIT[sys]}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }} align="right">{VOLUME_UNIT[sys]}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Conf.</TableCell>
                    <TableCell padding="checkbox" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {page.elements.map((el) => {
                    const r = resultById.get(el.polygonId);
                    const usesThickness = THICKNESS_ELEMENT_TYPES.includes(el.elementType);
                    const usesHeight = HEIGHT_ELEMENT_TYPES.includes(el.elementType);
                    const usedDefault = r?.dimensionSource === "default";
                    const sourceHint =
                      r?.dimensionSource && ["default", "schedule", "section", "notes"].includes(r.dimensionSource)
                        ? r.dimensionSource
                        : undefined;
                    const poly = polygonsById.get(el.polygonId);
                    return (
                      <TableRow
                        key={el.polygonId}
                        hover
                        selected={selected === el.polygonId}
                        onClick={() => setSelected(el.polygonId)}
                        sx={{ opacity: el.include ? 1 : 0.5 }}
                      >
                        <TableCell padding="checkbox">
                          <Checkbox
                            size="small"
                            checked={el.include}
                            disabled={disabled}
                            onChange={(e) => updateElement(el.polygonId, { include: e.target.checked })}
                          />
                        </TableCell>
                        <TableCell>{labelOf(el.polygonId)}</TableCell>
                        <TableCell>
                          <Select
                            size="small"
                            variant="standard"
                            value={el.elementType}
                            disabled={disabled}
                            onChange={(e) =>
                              updateElement(el.polygonId, { elementType: e.target.value as PdfElementType })
                            }
                            sx={{ minWidth: 104, fontSize: 13 }}
                          >
                            {PDF_ELEMENT_TYPE_OPTIONS.map((o) => (
                              <MenuItem key={o.value} value={o.value}>
                                {o.label}
                              </MenuItem>
                            ))}
                          </Select>
                        </TableCell>
                        {showViewColumn && (
                          <TableCell sx={{ fontSize: 12, color: "text.secondary", maxWidth: 110 }}>
                            {viewTitle(viewOfElement(el))}
                          </TableCell>
                        )}
                        <TableCell>
                          <TextField
                            size="small"
                            variant="standard"
                            sx={fieldSx}
                            value={el.tag ?? ""}
                            disabled={disabled}
                            onChange={(e) => updateElement(el.polygonId, { tag: e.target.value || null })}
                            slotProps={{ htmlInput: { style: { width: 44 } } }}
                          />
                        </TableCell>
                        <TableCell>
                          {usesThickness ? (
                            <LengthField
                              system={sys}
                              value={el.thicknessMm}
                              placeholder={el.thicknessMm == null ? fmtLen(r?.dimensionMm) : ""}
                              disabled={disabled}
                              error={usedDefault && el.thicknessMm == null}
                              helperText={el.thicknessMm == null ? sourceHint : undefined}
                              onCommit={(mm) => updateElement(el.polygonId, { thicknessMm: mm })}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {usesHeight ? (
                            <LengthField
                              system={sys}
                              value={el.heightMm}
                              placeholder={el.heightMm == null ? fmtLen(r?.dimensionMm) : ""}
                              disabled={disabled}
                              error={(usedDefault || r?.needs === "height") && el.heightMm == null}
                              helperText={el.heightMm == null ? (r?.needs === "height" ? "needed" : sourceHint) : undefined}
                              onCommit={(mm) => updateElement(el.polygonId, { heightMm: mm })}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {polygonsById.get(el.polygonId)?.kind === "line" ? (
                            <LengthField
                              system={sys}
                              value={el.widthMm}
                              placeholder={el.widthMm == null ? fmtLen(r?.widthMm) : ""}
                              disabled={disabled}
                              error={el.widthMm == null && !!r?.note?.includes("assumed")}
                              helperText={el.widthMm == null && r?.note?.includes("assumed") ? "default" : undefined}
                              onCommit={(mm) => updateElement(el.polygonId, { widthMm: mm })}
                            />
                          ) : el.needs === "size" ? (
                            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                              <LengthField
                                system={sys}
                                value={el.widthMm}
                                placeholder="W"
                                disabled={disabled}
                                error={!el.widthMm}
                                helperText={!el.widthMm ? "needed" : undefined}
                                onCommit={(mm) => updateElement(el.polygonId, { widthMm: mm })}
                              />
                              ×
                              <LengthField
                                system={sys}
                                value={el.lengthMm}
                                placeholder="L"
                                disabled={disabled}
                                onCommit={(mm) => updateElement(el.polygonId, { lengthMm: mm })}
                              />
                            </Box>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {r ? (
                            <Tooltip
                              title={
                                r.lengthM
                                  ? `${sys === "imperial" ? `${(r.lengthM * 3.2808).toFixed(1)} LF` : `${r.lengthM} m`} long × ${fmtLen(r.widthMm)} wide`
                                  : r.deductedAreaM2 > 0
                                    ? `Gross ${toArea(r.grossAreaM2, sys).toFixed(1)} ${AREA_UNIT[sys]}, openings −${toArea(r.deductedAreaM2, sys).toFixed(1)}`
                                    : ""
                              }
                            >
                              <span>{toArea(r.netAreaM2, sys).toFixed(sys === "imperial" ? 1 : 2)}</span>
                            </Tooltip>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {r?.needs ? (
                            <Chip size="small" color="warning" variant="outlined" label={r.needs === "height" ? "needs height" : "needs size"} />
                          ) : r && r.volumeM3 > 0 ? (
                            toVolume(r.volumeM3, sys).toFixed(2)
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <Tooltip title={[el.evidence, r?.note].filter(Boolean).join(" · ")}>
                            <Chip
                              size="small"
                              color={CONFIDENCE_COLOR[r?.confidence ?? el.confidence]}
                              label={el.source === "user" ? "edited" : el.source === "ai-placed" ? "AI-placed" : r?.confidence ?? el.confidence}
                              variant={el.source === "ai" ? "filled" : "outlined"}
                            />
                          </Tooltip>
                        </TableCell>
                        <TableCell padding="checkbox" sx={{ whiteSpace: "nowrap" }}>
                          {el.source === "ai-placed" && (
                            <>
                              <Tooltip title="Accept">
                                <Button size="small" sx={{ minWidth: 24, px: 0.5 }} disabled={disabled} onClick={(e) => { e.stopPropagation(); decide([el.polygonId], true); }}>
                                  ✓
                                </Button>
                              </Tooltip>
                              <Tooltip title="Reject">
                                <Button size="small" color="error" sx={{ minWidth: 24, px: 0.5 }} disabled={disabled} onClick={(e) => { e.stopPropagation(); decide([el.polygonId], false); }}>
                                  ✕
                                </Button>
                              </Tooltip>
                            </>
                          )}
                          {poly?.origin === "user" && (
                            <Tooltip title="Delete drawn shape">
                              <Button size="small" color="error" sx={{ minWidth: 24, px: 0.5 }} disabled={disabled} onClick={(e) => { e.stopPropagation(); removeUserShape(el.polygonId); }}>
                                ✕
                              </Button>
                            </Tooltip>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          {/* Steel read from the sheet */}
          {(page.rebarSchedule.length > 0 || page.meshReinforcement.length > 0) && (
            <Box sx={{ mt: 2 }}>
              <Typography sx={{ fontWeight: 600 }} variant="subtitle2" gutterBottom>
                Reinforcement read from this sheet
              </Typography>
              {page.rebarSchedule.map((row, i) => (
                <Typography key={`s${i}`} variant="body2" color="text.secondary">
                  Schedule {row.barMark ? `mark ${row.barMark}: ` : ""}
                  {row.numberOfBars} × Ø{row.diameterMm} × {row.lengthMm} mm
                  {row.member ? ` (${row.member})` : ""}
                </Typography>
              ))}
              {page.meshReinforcement.map((m, i) => (
                <Typography key={`m${i}`} variant="body2" color="text.secondary">
                  #{labelOf(m.polygonId)}: Ø{m.diameterMm} @ {m.spacingMm}, {m.layers} layer(s),{" "}
                  {m.directions === 2 ? "both ways" : "one way"}
                  {m.evidence ? ` — “${m.evidence}”` : ""}
                </Typography>
              ))}
            </Box>
          )}
        </Box>
      </Box>
      </>
      )}
    </Paper>
  );
};

export default PdfSheetReview;
