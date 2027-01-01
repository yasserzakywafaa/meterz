import { Box, ButtonBase, Chip, Collapse, Link, Paper, Typography } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlined";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RemoveIcon from "@mui/icons-material/Remove";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { AggregatedBoqResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import { groupOverlaps } from "../resultFacts";

type Level = "ok" | "check" | "off";
const ICON = {
  ok: <CheckIcon fontSize="small" color="success" />,
  check: <ErrorOutlineIcon fontSize="small" color="warning" />,
  off: <RemoveIcon fontSize="small" color="disabled" />,
};

const Row = ({ label, level, text, children }: { label: string; level: Level; text: string; children?: ReactNode }) => (
  <Box component="li" sx={{ display: "grid", gridTemplateColumns: { xs: "20px minmax(0, 1fr)", sm: "20px 200px minmax(0, 1fr)" }, columnGap: 1.5, py: 1, borderTop: "1px solid", borderColor: "divider" }} data-check={level}>
    {ICON[level]}
    <Typography variant="body2" sx={{ fontWeight: 600 }}>
      {label}
    </Typography>
    <Box sx={{ gridColumn: { xs: "2", sm: "3" }, minWidth: 0 }}>
      <Typography variant="body2" color="textSecondary">
        {text}
      </Typography>
      {children}
    </Box>
  </Box>
);

/** Text behind a link: closed until someone wants to check it. */
const Details = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation("dashboard");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Link component="button" type="button" variant="body2" aria-expanded={open} onClick={() => setOpen((v) => !v)} sx={{ textAlign: "start" }}>
        {t(open ? "bulkUpload.hybrid.hide" : "bulkUpload.hybrid.show")}
      </Link>
      <Collapse in={open} unmountOnExit>
        {children}
      </Collapse>
    </>
  );
};

/** How sure the measurement is, in sentences: what was read, what was assumed, and what to look at. */
const ConfidenceReport = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const [open, setOpen] = useState(false);
  const files = useMemo(
    () => result.fileResults.flatMap((f) => (f.qtoResult.success && f.qtoResult.metadata ? [{ fileName: f.fileName, meta: f.qtoResult.metadata as QtoConfidenceMeta }] : [])),
    [result],
  );
  const overlaps = useMemo(() => groupOverlaps(files), [files]);
  if (!files.length) return null;

  const metas = files.map((f) => f.meta);
  const sum = (of: (m: QtoConfidenceMeta) => number | undefined) => metas.reduce((n, m) => n + (of(m) ?? 0), 0);
  const isPdf = metas.every((m) => m.source === "pdf-ai");
  // the least sure file decides
  const unit = (["low", "medium", "high"] as const).find((level) => metas.some((m) => m.unit_confidence === level));
  const byAi = sum((m) => m.auto_detected_layers);
  const byHand = sum((m) => m.user_mapped_layers);
  const printed = sum((m) => m.thickness_from_layer_name);
  const entered = sum((m) => m.thickness_from_user_override);
  const assumed = sum((m) => m.thickness_from_default);
  const dia = { named: sum((m) => m.diameter_from_layer_name), entered: sum((m) => m.diameter_from_user_override), assumed: sum((m) => m.diameter_from_default_16mm) };
  const moved = sum((m) => m.reclassified_count);
  const openings = sum((m) => m.deductions_applied);
  // drawings (DWG/DXF) and older results name their overlaps in sentences
  const sentences = files.flatMap((f) => (f.meta.overlaps ? [] : (f.meta.overlap_warnings ?? []).map((text) => ({ fileName: f.fileName, text }))));
  const places = overlaps.reduce((n, g) => n + g.count, 0) + sentences.length;
  const callouts = { kg: sum((m) => m.annotation_steel?.weight_kg), count: sum((m) => m.annotation_steel?.callouts) };
  const unsure = sum((m) => m.text_steel_pending_review?.annotation_count);
  const measured = byAi + byHand;
  const type = (e: string) => t(`bulkUpload.confidence.element.${e}` as never) as string;

  const rows: { key: string; level: Level; text: string; details?: ReactNode }[] = [
    { key: isPdf ? "scale" : "units", level: unit === "high" ? "ok" : "check", text: t(`bulkUpload.confidence.${isPdf ? "scaleText" : "unitsText"}.${unit ?? "low"}`) },
    isPdf
      ? {
          key: "elements",
          level: measured ? "ok" : "off",
          text: !measured ? t("bulkUpload.confidence.elementsNone") : `${t("bulkUpload.confidence.elementsAi", { count: byAi })} ${byHand ? t("bulkUpload.confidence.elementsHand", { count: byHand }) : t("bulkUpload.confidence.elementsUntouched")}`,
        }
      : { key: "layers", level: byAi ? "check" : "ok", text: t("bulkUpload.confidence.layersText", { auto: byAi, user: byHand }) },
    {
      key: "thickness",
      level: assumed ? "check" : printed + entered ? "ok" : "off",
      text: printed + entered + assumed ? t(isPdf ? "bulkUpload.confidence.thicknessPdf" : "bulkUpload.confidence.thicknessCad", { printed, entered, assumed }) : t("bulkUpload.confidence.thicknessNone"),
    },
    ...(isPdf
      ? []
      : ([
          { key: "diameter", level: dia.assumed ? "check" : "ok", text: t("bulkUpload.confidence.diameterText", dia) },
          { key: "moved", level: moved ? "check" : "ok", text: t("bulkUpload.confidence.movedText", { count: moved }) },
        ] as const)),
    {
      key: "overlaps",
      level: places ? "check" : "ok",
      text: places ? t("bulkUpload.confidence.overlapsText", { count: places }) : t("bulkUpload.confidence.overlapsNone"),
      details: places > 0 && (
        <>
          {overlaps.length > 0 && (
            <Box component="ul" sx={{ m: 0, my: 0.5, paddingInlineStart: 2.5 }}>
              {overlaps.map((g) => (
                <Typography component="li" variant="body2" key={g.types.join()} data-overlap-group={g.count}>
                  {t("bulkUpload.confidence.pair", { a: type(g.types[0]), b: type(g.types[1]), count: g.count })}
                </Typography>
              ))}
            </Box>
          )}
          <Details>
            <Box sx={{ mt: 1, maxHeight: 320, overflow: "auto" }}>
              {overlaps.map((g) =>
                g.sheets.map((s) => (
                  <Box key={`${g.types.join()}|${s.fileName}|${s.page}|${s.view}`} sx={{ mb: 1 }}>
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                      <bdi>{s.fileName}</bdi>
                      {`, ${t("bulkUpload.review.sheet", { n: s.page })}`}
                      {s.view && (
                        <>
                          , <bdi>{s.view}</bdi>
                        </>
                      )}
                    </Typography>
                    <Typography variant="caption" color="textSecondary" component="div">
                      {t("bulkUpload.confidence.pair", { a: type(g.types[0]), b: type(g.types[1]), count: s.count })}
                      {" ("}
                      {s.marks.length > 0 && <bdi dir="ltr">{s.marks.map((m) => `${m.text}${m.count > 1 ? ` × ${m.count}` : ""}`).join(", ")}</bdi>}
                      {s.marks.length > 0 && s.unmarked > 0 && "; "}
                      {s.unmarked > 0 && t("bulkUpload.confidence.unmarked", { count: s.unmarked })}
                      {")"}
                    </Typography>
                  </Box>
                )),
              )}
              {sentences.map((s, i) => (
                <Typography key={i} variant="body2" color="textSecondary" dir="auto" sx={{ overflowWrap: "anywhere" }}>
                  {s.fileName}: {s.text}
                </Typography>
              ))}
            </Box>
          </Details>
        </>
      ),
    },
    { key: "openings", level: openings ? "ok" : "off", text: openings ? t("bulkUpload.confidence.openingsText", { count: openings }) : t("bulkUpload.confidence.openingsNone") },
    ...(isPdf
      ? []
      : ([
          {
            key: "callouts",
            level: unsure ? "check" : callouts.count ? "ok" : "off",
            text:
              [callouts.count && t("bulkUpload.confidence.calloutsText", { t: fmt(callouts.kg / 1000), count: callouts.count }), unsure && t("bulkUpload.confidence.calloutsUnsure", { count: unsure })].filter(Boolean).join(" ") ||
              t("bulkUpload.confidence.calloutsNone"),
          },
        ] as const)),
  ];
  const toCheck = rows.filter((r) => r.level === "check").length;

  return (
    <Paper variant="outlined" sx={{ mb: 3 }} data-confidence-report>
      <ButtonBase onClick={() => setOpen((v) => !v)} aria-expanded={open} sx={{ width: "100%", display: "flex", justifyContent: "space-between", gap: 1, px: 2.5, py: 1.5, textAlign: "start" }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5 }}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.confidence.title")}
          </Typography>
          <Chip size="small" color={toCheck ? "warning" : "success"} label={toCheck ? t("bulkUpload.confidence.toCheck", { count: toCheck }) : t("bulkUpload.confidence.nothingToCheck")} />
        </Box>
        {open ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </ButtonBase>
      <Collapse in={open} unmountOnExit>
        <Box component="ul" sx={{ listStyle: "none", m: 0, px: 2.5, pt: 0, pb: 1.5 }}>
          {rows.map((r) => (
            <Row key={r.key} label={t(`bulkUpload.confidence.label.${r.key}` as never)} level={r.level} text={r.text}>
              {r.details}
            </Row>
          ))}
        </Box>
      </Collapse>
    </Paper>
  );
};

export default ConfidenceReport;
