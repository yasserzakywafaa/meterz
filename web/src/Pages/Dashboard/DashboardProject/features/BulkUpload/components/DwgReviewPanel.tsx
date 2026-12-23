import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useState } from "react";

import { AggregatedBoqResult, DwgReviewIssue, QsCheck, QtoConfidenceMeta } from "src/shared/types/bulkUpload";

const STEEL_DESCRIPTION = "Reinforcement Steel Bars";

const SEVERITY_COLOR: Record<string, "error" | "warning" | "info"> = {
  error: "error",
  warning: "warning",
  info: "info",
};

const KIND_LABEL: Record<DwgReviewIssue["kind"], string> = {
  missing: "Missing",
  double_counted: "Double counted",
  wrong_value: "Wrong value",
  multiplier: "Typical floors",
  out_of_scope: "Out of scope",
  other: "Other",
};

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Multiply one file's steel by the number of floors its plan represents.
 * This is the only place a review finding changes a quantity, and only when the QS clicks Apply.
 */
/** The steel comes from rebar schedules: a drawing's floor multiplier no longer applies to it. */
const steelFromSchedules = (result: AggregatedBoqResult) => (result.rebarSchedules?.used_kg ?? result.rebarSchedules?.total_kg ?? 0) > 0;

export const applySteelMultiplier = (
  result: AggregatedBoqResult,
  fileIndex: number,
  factor: number,
): AggregatedBoqResult => {
  const file = result.fileResults[fileIndex];
  if (!file?.qtoResult.success || factor < 2 || steelFromSchedules(result)) return result;
  const steel = file.qtoResult.qto.summary.steel;
  const addedT = steel.weight_tonnes * (factor - 1);
  const addedM = steel.length_m * (factor - 1);
  const note = `x${factor} typical floors applied to ${file.fileName}`;
  const meta = (file.qtoResult.metadata || {}) as QtoConfidenceMeta;
  const fileResults = result.fileResults.map((f, i) =>
    i !== fileIndex
      ? f
      : {
          ...f,
          qtoResult: {
            ...f.qtoResult,
            qto: {
              ...f.qtoResult.qto,
              summary: {
                ...f.qtoResult.qto.summary,
                steel: { length_m: round2(steel.length_m * factor), weight_tonnes: round2(steel.weight_tonnes * factor) },
              },
            },
            boq: {
              items: f.qtoResult.boq.items.map((it) =>
                it.description === STEEL_DESCRIPTION
                  ? { ...it, quantity: round2((it.quantity ?? 0) * factor), notes: `${it.notes || ""}; ${note}` }
                  : it,
              ),
            },
            metadata: (meta.ai_review?.multiplier
              ? { ...meta, ai_review: { ...meta.ai_review, multiplier: { ...meta.ai_review.multiplier, applied: true } } }
              : meta) as Record<string, unknown>,
          },
        },
  );
  return {
    ...result,
    fileResults,
    totalSteel: {
      length_m: round2(result.totalSteel.length_m + addedM),
      weight_tonnes: round2(result.totalSteel.weight_tonnes + addedT),
    },
    mergedBoq: {
      items: result.mergedBoq.items.map((it) =>
        it.description === STEEL_DESCRIPTION
          ? { ...it, quantity: round2((it.quantity ?? 0) + addedT), notes: `${it.notes || ""}; ${note}` }
          : it,
      ),
    },
  };
};

interface FindingRowProps {
  severity: string;
  chip: string;
  itemId?: string | null;
  message: string;
  evidence?: string | null;
  onDismiss: () => void;
}

const FindingRow = ({ severity, chip, itemId, message, evidence, onDismiss }: FindingRowProps) => (
  <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start", py: 0.75, borderBottom: "1px solid", borderColor: "divider" }}>
    <Chip size="small" color={SEVERITY_COLOR[severity] || "default"} label={chip} sx={{ minWidth: 92 }} />
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="body2">
        {itemId && <strong>{itemId} </strong>}
        {message}
      </Typography>
      {evidence && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          On the drawing: “{evidence}”
        </Typography>
      )}
    </Box>
    <Button size="small" onClick={onDismiss}>
      Dismiss
    </Button>
  </Box>
);

interface DwgReviewPanelProps {
  result: AggregatedBoqResult;
  onResultChange?: (result: AggregatedBoqResult) => void;
}

/** "QS checks & AI review" for DWG/DXF files: rule checks, AI findings, overlay images. */
const DwgReviewPanel = ({ result, onResultChange }: DwgReviewPanelProps) => {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [image, setImage] = useState<{ title: string; src: string } | null>(null);

  const files = result.fileResults
    .map((f, index) => ({ f, index, meta: (f.qtoResult.metadata || {}) as QtoConfidenceMeta }))
    .filter(({ f, meta }) => f.qtoResult.success && ((meta.qs_checks?.length ?? 0) > 0 || meta.ai_review || meta.ai_review_error));
  if (files.length === 0) return null;

  const dismiss = (key: string) => setDismissed((s) => new Set(s).add(key));

  return (
    <Paper variant="outlined" sx={{ p: 2.5, mb: 4, borderColor: "divider" }}>
      <Typography variant="h6" sx={{ fontWeight: 600 }}>
        QS checks &amp; AI review
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
        Quantities come from the drawing geometry and callouts only. These are flags to check; none of them changes a
        number unless you apply it.
      </Typography>
      {files.map(({ f, index, meta }) => {
        const checks = (meta.qs_checks || []).map((c: QsCheck, i) => ({ c, key: `${index}-c${i}` }))
          .filter(({ key }) => !dismissed.has(key));
        const review = meta.ai_review;
        const issues = (review?.issues || []).map((issue, i) => ({ issue, key: `${index}-a${i}` }))
          .filter(({ key }) => !dismissed.has(key));
        const mult = review?.multiplier;
        return (
          <Box key={index} sx={{ mb: 3 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              {f.fileName}
            </Typography>

            {checks.length > 0 && (
              <Box sx={{ mb: 1.5 }}>
                <Typography variant="overline" sx={{ color: "text.secondary" }}>
                  Code checks
                </Typography>
                {checks.map(({ c, key }) => (
                  <FindingRow
                    key={key}
                    severity={c.severity}
                    chip={c.severity === "info" ? "Info" : c.severity === "error" ? "Error" : "Check"}
                    itemId={c.itemId}
                    message={c.message}
                    onDismiss={() => dismiss(key)}
                  />
                ))}
              </Box>
            )}

            {meta.ai_review_error && (
              <Alert severity="info" sx={{ mb: 1.5 }}>
                The AI review did not run for this file ({meta.ai_review_error}). The takeoff above is complete.
              </Alert>
            )}

            {review && (
              <Box sx={{ mb: 1.5 }}>
                <Typography variant="overline" sx={{ color: "text.secondary" }}>
                  AI review ({review.viewsReviewed} view{review.viewsReviewed === 1 ? "" : "s"})
                </Typography>
                {issues.length === 0 && !mult && (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    No issues raised.
                  </Typography>
                )}
                {issues.map(({ issue, key }) => (
                  <FindingRow
                    key={key}
                    severity={issue.severity}
                    chip={KIND_LABEL[issue.kind] || "Other"}
                    itemId={issue.itemId}
                    message={issue.message}
                    evidence={issue.evidence}
                    onDismiss={() => dismiss(key)}
                  />
                ))}
                {review.warnings.map((w, i) => (
                  <Typography key={i} variant="caption" sx={{ display: "block", color: "text.secondary" }}>
                    {w}
                  </Typography>
                ))}
              </Box>
            )}

            {mult && (
              <Alert
                severity={mult.applied ? "success" : "warning"}
                sx={{ mb: 1.5 }}
                action={
                  !mult.applied && onResultChange && !steelFromSchedules(result) ? (
                    <Tooltip title={`Multiply this file's steel by ${mult.factor}`}>
                      <Button color="inherit" size="small" onClick={() => onResultChange(applySteelMultiplier(result, index, mult.factor))}>
                        Apply ×{mult.factor}
                      </Button>
                    </Tooltip>
                  ) : undefined
                }
              >
                {mult.applied
                  ? `Steel multiplied by ${mult.factor} (typical floors).`
                  : steelFromSchedules(result)
                    ? `This plan may represent ${mult.factor} floors: “${mult.evidence}”. The steel comes from the rebar schedules, so check that they list every floor.`
                    : `This plan may represent ${mult.factor} floors: “${mult.evidence}”. The steel total is for one floor.`}
              </Alert>
            )}

            {review && review.images.length > 0 && (
              <Box>
                <Typography variant="overline" sx={{ color: "text.secondary" }}>
                  Takeoff drawn over the plan
                </Typography>
                <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 1 }}>
                  {review.images.map((img, i) => (
                    <Box
                      key={i}
                      component="img"
                      src={img.src}
                      alt={img.title}
                      title={img.title}
                      onClick={() => setImage(img)}
                      sx={{ height: 120, border: "1px solid", borderColor: "divider", cursor: "zoom-in", flexShrink: 0 }}
                    />
                  ))}
                </Stack>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  Green S#/C#: measured bar sets and counted bars · Blue M#: slab mesh areas · Grey: deducted openings ·
                  Red U#: callouts not measured
                </Typography>
              </Box>
            )}
          </Box>
        );
      })}
      <Dialog open={!!image} onClose={() => setImage(null)} maxWidth="xl" fullWidth>
        <DialogTitle sx={{ paddingInlineEnd: 6 }}>
          {image?.title}
          <IconButton onClick={() => setImage(null)} sx={{ position: "absolute", right: 8, top: 8 }} aria-label="close">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {image && <Box component="img" src={image.src} alt={image.title} sx={{ width: "100%", height: "auto" }} />}
        </DialogContent>
      </Dialog>
    </Paper>
  );
};

export default DwgReviewPanel;
