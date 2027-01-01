import { Box, ButtonBase, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelTakeoff } from "src/shared/types/steel";
import { decisionCounts } from "../../resultFacts";
import { shownKg, STEEL_STEPS, stepOf, type ReviewView } from "./steelSteps";

/** The decisions, and the five steps with their steel so far; any of them can be opened at any time. */
const SteelStepNav = ({ steel, active, onChange }: { steel: SteelTakeoff; active: ReviewView; onChange: (view: ReviewView) => void }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const counts = decisionCounts(steel);
  const shown = useMemo(() => shownKg(steel), [steel]);
  const amount = (kg: number, open: boolean) => `${t("bulkUpload.steel.kg", { v: fmt(kg) })}${open ? ` · ${t("bulkUpload.steel.partialShort")}` : ""}`;
  const views: { id: ReviewView; text: string }[] = [
    { id: "decisions", text: counts.all ? t("bulkUpload.steel.decide.count", { open: counts.bars + counts.sections, rules: counts.rules }) : t("bulkUpload.steel.decide.nothingOpen") },
    ...STEEL_STEPS.map((id) => {
      return { id, text: amount(shown.step(id), steel.lines.some((l) => stepOf(l) === id && l.status === "open")) };
    }),
    { id: "total", text: amount(steel.total_kg, steel.partial) },
  ];
  return (
    <Box component="nav" aria-label={t("bulkUpload.steel.steps")} sx={{ display: "flex", flexWrap: { sm: "wrap" }, overflowX: { xs: "auto", sm: "visible" }, border: "1px solid", borderColor: "divider", bgcolor: "background.paper", mb: 2.5 }}>
      {views.map((s, i) => (
        <ButtonBase
          key={s.id}
          onClick={() => onChange(s.id)}
          aria-current={s.id === active ? "step" : undefined}
          sx={{
            flex: { xs: "0 0 auto", sm: "1 1 130px" },
            flexDirection: "column",
            alignItems: "flex-start",
            textAlign: "start",
            px: 1.5,
            py: 1.25,
            borderBottom: "3px solid",
            borderColor: s.id === active ? "primary.main" : "transparent",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: s.id === active ? 700 : 500 }}>
            {i > 0 && `${i}. `}
            {t(`bulkUpload.steel.step.${s.id}`)}
          </Typography>
          <Typography variant="caption" color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
            {s.text}
          </Typography>
        </ButtonBase>
      ))}
    </Box>
  );
};

export default SteelStepNav;
