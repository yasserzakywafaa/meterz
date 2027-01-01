import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CorrectionInput } from "src/shared/types/steel";
import { useBulkUploadContext } from "../store/Provider";
import { formatLength, parseLength, UnitSystem } from "./lengths";
import { type ElementRef, type SheetRef, takeoffFacts } from "./reviewSummary";

const NeedRow = ({ text, children }: { text: string; children?: React.ReactNode }) => (
  <Box
    sx={{
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 1.5,
      py: 1.25,
      borderTop: "1px solid",
      borderColor: "divider",
    }}
  >
    <Typography variant="body2" sx={{ flex: "1 1 280px" }}>
      {text}
    </Typography>
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>{children}</Box>
  </Box>
);

interface ReviewNeedsProps {
  unitSystem: UnitSystem;
  /** Under the decisions about the steel: its own title, and nothing when there is nothing to check. */
  belowSteel?: boolean;
}

/** What the takeoff of the concrete needs from a person: scales, heights, sizes, and elements the AI placed. */
const ReviewNeeds = ({ unitSystem, belowSteel }: ReviewNeedsProps) => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const { pdfTakeoff, isProcessing } = store.state;
  const facts = useMemo(() => (pdfTakeoff ? takeoffFacts(pdfTakeoff) : null), [pdfTakeoff]);

  // Storey height stated on the drawings, else 3 m
  const statedHeight = useMemo(() => {
    const heights = (pdfTakeoff?.files ?? []).flatMap((f) =>
      f.draft.pages.flatMap((p) => (p.projectData?.storeyHeights ?? []).map((h) => h.heightMm)),
    );
    return heights.find((h) => h > 0) ?? 3000;
  }, [pdfTakeoff]);
  const [heightText, setHeightText] = useState(() => formatLength(statedHeight, unitSystem));
  const [scaleText, setScaleText] = useState<Record<string, string>>({});
  const [sizeText, setSizeText] = useState<Record<string, { w: string; l: string }>>({});

  if (!facts) return null;

  const sheetName = (s: SheetRef) => `${t("bulkUpload.review.sheet", { n: s.pageNumber })}${s.title ? ` (${s.title})` : ""}`;
  const heightMm = parseLength(heightText, unitSystem);
  const imperial = unitSystem === "imperial";
  const correct = (kind: CorrectionInput["kind"], refs: ElementRef[], set: CorrectionInput["set"]) =>
    manager.correct(refs.map(({ fileName, pageIndex, polygonId }) => ({ kind, place: { fileName, pageIndex, polygonId }, set })));

  // The few things that need the user, most important first (max 5)
  const needs: React.ReactNode[] = [];
  if (facts.scaleProblems.length) {
    const s = facts.scaleProblems;
    needs.push(
      <NeedRow
        key="scale"
        text={t("bulkUpload.review.scale", {
          sheets: `${s.slice(0, 3).map(sheetName).join(", ")}${s.length > 3 ? ` ${t("bulkUpload.review.andMore", { count: s.length - 3 })}` : ""}`,
        })}
      >
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.scaleViews.slice(0, 6).map((v) => {
            const key = `${v.fileName}#${v.pageIndex}#${v.viewId}`;
            const ratio = parseFloat(scaleText[key] ?? "");
            const ok = Number.isFinite(ratio) && ratio > 0;
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {t("bulkUpload.review.sheet", { n: v.pageNumber })}
                  {v.title ? ` · ${v.title}` : ""}
                </Typography>
                <Typography variant="body2" dir="ltr">1 :</Typography>
                <TextField
                  size="small"
                  value={scaleText[key] ?? ""}
                  label={t("bulkUpload.review.scaleField")}
                  placeholder={v.impliedRatio ? String(v.impliedRatio) : v.ratioUsed ? String(v.ratioUsed) : "100"}
                  onChange={(e) => setScaleText((all) => ({ ...all, [key]: e.target.value }))}
                  disabled={isProcessing}
                  sx={{ width: 100 }}
                />
                <Button
                  size="small"
                  variant="contained"
                  disabled={isProcessing || !ok}
                  onClick={() => manager.correct([{ kind: "scale", place: { fileName: v.fileName, pageIndex: v.pageIndex, viewId: v.viewId }, set: { ratio } }])}
                >
                  {t("bulkUpload.review.apply")}
                </Button>
              </Box>
            );
          })}
        </Stack>
      </NeedRow>,
    );
  }
  if (facts.needsHeight.length) {
    needs.push(
      <NeedRow
        key="height"
        text={t("bulkUpload.review.height", { count: facts.needsHeight.length })}
      >
        <TextField
          size="small"
          label={t("bulkUpload.review.heightField", { unit: imperial ? "ft-in" : "mm" })}
          value={heightText}
          onChange={(e) => setHeightText(e.target.value)}
          error={!!heightText.trim() && heightMm == null}
          disabled={isProcessing}
          sx={{ width: 130 }}
        />
        <Button
          size="small"
          variant="contained"
          disabled={isProcessing || heightMm == null}
          onClick={() => correct("height", facts.needsHeight, { heightMm: heightMm! })}
        >
          {t("bulkUpload.review.applyAll")}
        </Button>
      </NeedRow>,
    );
  }
  if (facts.aiPlaced.length) {
    needs.push(
      <NeedRow
        key="placed"
        text={t("bulkUpload.review.placed", { count: facts.aiPlaced.length })}
      >
        <Button
          size="small"
          variant="contained"
          disabled={isProcessing}
          onClick={() => correct("placed", facts.aiPlaced, { include: true })}
        >
          {t("bulkUpload.review.acceptAll")}
        </Button>
        <Button
          size="small"
          variant="outlined"
          color="error"
          disabled={isProcessing}
          onClick={() => correct("placed", facts.aiPlaced, { include: false })}
        >
          {t("bulkUpload.review.rejectAll")}
        </Button>
      </NeedRow>,
    );
  }
  if (facts.needsSize.length) {
    needs.push(
      <NeedRow key="size" text={t("bulkUpload.review.size", { count: facts.needsSize.length })}>
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.needsSizeLabelled.slice(0, 8).map((r) => {
            const key = `${r.fileName}#${r.pageIndex}#${r.polygonId}`;
            const typed = sizeText[key] ?? { w: "", l: "" };
            const w = parseLength(typed.w, unitSystem);
            const l = parseLength(typed.l, unitSystem);
            // the same tag elsewhere gets the same size (footing F1 is F1 on every sheet)
            const sameTag = r.tag ? facts.needsSizeLabelled.filter((o) => o.tag === r.tag) : [r];
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {r.tag || r.elementType} · {t("bulkUpload.review.sheet", { n: r.pageNumber })}
                </Typography>
                {(["w", "l"] as const).map((k) => (
                  <TextField
                    key={k}
                    size="small"
                    label={t(k === "w" ? "bulkUpload.review.widthField" : "bulkUpload.review.lengthField", { unit: imperial ? "ft-in" : "mm" })}
                    value={typed[k]}
                    onChange={(e) => setSizeText((s) => ({ ...s, [key]: { ...typed, [k]: e.target.value } }))}
                    error={!!typed[k].trim() && parseLength(typed[k], unitSystem) == null}
                    disabled={isProcessing}
                    sx={{ width: 130 }}
                  />
                ))}
                <Button
                  size="small"
                  variant="contained"
                  disabled={isProcessing || w == null || l == null}
                  onClick={() => correct("size", sameTag, { widthMm: w!, lengthMm: l! })}
                >
                  {sameTag.length > 1 ? t("bulkUpload.review.applyTo", { count: sameTag.length }) : t("bulkUpload.review.apply")}
                </Button>
              </Box>
            );
          })}
          {facts.needsSizeLabelled.length > 8 && (
            <Typography variant="caption" color="textSecondary">
              {t("bulkUpload.review.sizeMore", { count: facts.needsSizeLabelled.length - 8 })}
            </Typography>
          )}
        </Stack>
      </NeedRow>,
    );
  }
  if (facts.aiErrors + facts.aiWarnings > 0) {
    needs.push(
      <NeedRow key="ai" text={t("bulkUpload.review.aiPoints", { count: facts.aiErrors + facts.aiWarnings })} />,
    );
  }
  if (needs.length < 5 && facts.actionWarningSheets.length) {
    const s = facts.actionWarningSheets;
    needs.push(
      <NeedRow key="warn" text={t("bulkUpload.review.sheetNotes", { count: s.length })} />,
    );
  }

  if (belowSteel && !needs.length) return null;
  return (
    <Box sx={belowSteel ? { mt: 3 } : undefined} data-review-needs>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mb: 1 }}>
        {t(belowSteel ? "bulkUpload.review.alsoCheck" : "bulkUpload.review.needs")}
      </Typography>
      {needs.length ? (
        needs.slice(0, 5)
      ) : (
        <Typography variant="body2" color="textSecondary">
          {t("bulkUpload.review.nothing")}
        </Typography>
      )}
    </Box>
  );
};

export default ReviewNeeds;
