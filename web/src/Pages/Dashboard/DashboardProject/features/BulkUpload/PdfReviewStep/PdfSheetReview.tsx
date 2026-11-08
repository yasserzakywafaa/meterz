import {
  Alert,
  Box,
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
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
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
  onChange: (update: (page: PdfDraftPage) => PdfDraftPage) => void;
}

const numOrNull = (v: string): number | null => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const PdfSheetReview = ({
  fileName,
  page,
  preview,
  results,
  scaleResults,
  disabled,
  onChange,
}: PdfSheetReviewProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [fitToElements, setFitToElements] = useState(true);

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
  const guessElementType = (polygonId: string): PdfElementType => {
    const poly = page.polygons.find((p) => p.id === polygonId);
    if (!poly) return "slab";
    if (poly.kind === "line") return "beam";
    const w = poly.bbox[2] - poly.bbox[0];
    const h = poly.bbox[3] - poly.bbox[1];
    const aspect = Math.max(w, h) / Math.max(1e-6, Math.min(w, h));
    const largest = Math.max(...page.polygons.map((p) => p.area_pt2));
    if (aspect >= 6) return "wall";
    if (aspect <= 2 && poly.area_pt2 < largest * 0.02) return "column";
    return "slab";
  };

  // Clicking an outline the AI did not label adds it as a new element.
  const handlePolygonClick = (polygonId: string) => {
    if (disabled) return;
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
    <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
      {/* Header */}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mb: 1.5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, mr: "auto" }}>
          {fileName} · Sheet {page.pageNumber}
          {page.title ? ` — ${page.title}` : ""}
        </Typography>
        <Chip size="small" label={page.sheetType} variant="outlined" />
      </Box>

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
      {page.warnings.map((w, i) => (
        <Alert key={i} severity="info" sx={{ mb: 1 }}>
          {w}
        </Alert>
      ))}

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
              viewBox={viewBox}
              style={{ width: "100%", maxHeight: 560, display: "block" }}
              role="img"
              aria-label={`Sheet ${page.pageNumber}`}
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
                        strokeDasharray={active ? undefined : "4 3"}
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
                    strokeDasharray={active ? undefined : "3 2"}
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
            </svg>
          </Box>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
              Coloured = measured · dashed grey shapes / blue lines = not used (click to add)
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
              {preview ? " Click an outline on the drawing to add one." : ""}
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
                      <Tooltip title="Slab/raft/footing thickness or beam depth, mm">
                        <span>Thk (mm)</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                      <Tooltip title="Wall/column/pile height, mm">
                        <span>Ht (mm)</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                      <Tooltip title="Width of a beam, strip footing or wall measured along a line (L…), mm">
                        <span>W (mm)</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }} align="right">Net m²</TableCell>
                    <TableCell sx={{ fontWeight: 600 }} align="right">m³</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Conf.</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {page.elements.map((el) => {
                    const r = resultById.get(el.polygonId);
                    const usesThickness = THICKNESS_ELEMENT_TYPES.includes(el.elementType);
                    const usesHeight = HEIGHT_ELEMENT_TYPES.includes(el.elementType);
                    const usedDefault = r?.dimensionSource === "default";
                    const usedSchedule = r?.dimensionSource === "schedule";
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
                            <TextField
                              size="small"
                              variant="standard"
                              sx={fieldSx}
                              type="number"
                              value={el.thicknessMm ?? ""}
                              placeholder={usedDefault || usedSchedule ? String(r?.dimensionMm ?? "") : ""}
                              disabled={disabled}
                              error={usedDefault && el.thicknessMm == null}
                              helperText={el.thicknessMm == null ? (usedDefault ? "default" : usedSchedule ? "schedule" : undefined) : undefined}
                              onChange={(e) => updateElement(el.polygonId, { thicknessMm: numOrNull(e.target.value) })}
                              slotProps={{ htmlInput: { style: { width: 52 } } }}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {usesHeight ? (
                            <TextField
                              size="small"
                              variant="standard"
                              sx={fieldSx}
                              type="number"
                              value={el.heightMm ?? ""}
                              placeholder={usedDefault || usedSchedule ? String(r?.dimensionMm ?? "") : ""}
                              disabled={disabled}
                              error={usedDefault && el.heightMm == null}
                              helperText={el.heightMm == null ? (usedDefault ? "default" : usedSchedule ? "schedule" : undefined) : undefined}
                              onChange={(e) => updateElement(el.polygonId, { heightMm: numOrNull(e.target.value) })}
                              slotProps={{ htmlInput: { style: { width: 52 } } }}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {polygonsById.get(el.polygonId)?.kind === "line" ? (
                            <TextField
                              size="small"
                              variant="standard"
                              sx={fieldSx}
                              type="number"
                              value={el.widthMm ?? ""}
                              placeholder={r?.widthMm ? String(r.widthMm) : ""}
                              disabled={disabled}
                              error={el.widthMm == null && !!r?.note?.includes("assumed")}
                              helperText={el.widthMm == null && r?.note?.includes("assumed") ? "default" : undefined}
                              onChange={(e) => updateElement(el.polygonId, { widthMm: numOrNull(e.target.value) })}
                              slotProps={{ htmlInput: { style: { width: 52 } } }}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {r ? (
                            <Tooltip
                              title={
                                r.lengthM
                                  ? `${r.lengthM} m long × ${r.widthMm} mm wide`
                                  : r.deductedAreaM2 > 0
                                    ? `Gross ${r.grossAreaM2} m², openings −${r.deductedAreaM2} m²`
                                    : ""
                              }
                            >
                              <span>{r.netAreaM2.toFixed(2)}</span>
                            </Tooltip>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell align="right">{r && r.volumeM3 > 0 ? r.volumeM3.toFixed(2) : "—"}</TableCell>
                        <TableCell>
                          <Tooltip title={el.evidence || r?.note || ""}>
                            <Chip
                              size="small"
                              color={CONFIDENCE_COLOR[r?.confidence ?? el.confidence]}
                              label={el.source === "user" ? "edited" : r?.confidence ?? el.confidence}
                              variant={el.source === "user" ? "outlined" : "filled"}
                            />
                          </Tooltip>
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
    </Paper>
  );
};

export default PdfSheetReview;
