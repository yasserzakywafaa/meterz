import { Box, ButtonBase, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelTakeoff } from "src/shared/types/steel";
import { STEEL_STEPS, stepOf } from "./steelSteps";

/** The five steps, each with its steel so far; any step can be opened at any time. */
const SteelStepNav = ({ steel, active, onChange }: { steel: SteelTakeoff; active: number; onChange: (step: number) => void }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const steps = [
    ...STEEL_STEPS.map((id) => {
      const lines = steel.lines.filter((l) => stepOf(l.rule) === id);
      return { id, kg: lines.reduce((a, l) => a + l.kg, 0), open: lines.some((l) => l.status === "open") };
    }),
    { id: "total" as const, kg: steel.total_kg, open: steel.partial },
  ];
  return (
    <Box component="nav" aria-label={t("bulkUpload.steel.steps")} sx={{ display: "flex", flexWrap: "wrap", border: "1px solid", borderColor: "divider", bgcolor: "background.paper", mb: 2.5 }}>
      {steps.map((s, i) => (
        <ButtonBase
          key={s.id}
          onClick={() => onChange(i)}
          aria-current={i === active ? "step" : undefined}
          sx={{
            flex: "1 1 130px",
            flexDirection: "column",
            alignItems: "flex-start",
            textAlign: "start",
            px: 1.5,
            py: 1.25,
            borderBottom: "3px solid",
            borderColor: i === active ? "primary.main" : "transparent",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: i === active ? 700 : 500 }}>
            {i + 1}. {t(`bulkUpload.steel.step.${s.id}`)}
          </Typography>
          <Typography variant="caption" color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
            {t("bulkUpload.steel.kg", { v: fmt(s.kg) })}{s.open ? ` · ${t("bulkUpload.steel.partialShort")}` : ""}
          </Typography>
        </ButtonBase>
      ))}
    </Box>
  );
};

export default SteelStepNav;
