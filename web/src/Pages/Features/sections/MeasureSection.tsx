import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SectionWrapper } from "src/components/shared/LandingSections";
import { elementColors, fontMono } from "src/application/shared/themes";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { SAMPLE_ROWS } from "src/components/shared/TakeoffSample/sampleTakeoff";

const Line = ({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) => (
  <Box
    sx={{
      display: "flex",
      flexWrap: "wrap",
      justifyContent: "space-between",
      columnGap: 3,
      py: 1.25,
      borderTop: 1,
      borderColor: strong ? "borderStrong" : "divider",
      fontWeight: strong ? 600 : 400,
      fontVariantNumeric: "tabular-nums",
    }}
  >
    <Box component="dt" sx={{ color: strong ? "text.primary" : "text.secondary" }}>
      {label}
    </Box>
    <Box component="dd" sx={{ m: 0 }}>
      <bdi>{children}</bdi>
    </Box>
  </Box>
);

/** Follows one footing type from the note on the drawing to its two quantities. */
const MeasureSection = () => {
  const { t } = useTranslation("page");
  const n = useNumberFormat();
  const quantity = (key: string) => n(SAMPLE_ROWS.find((row) => row.key === key)?.quantity ?? 0);

  return (
    <SectionWrapper id="how-it-works">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 5fr) minmax(0, 6fr)" },
          gap: { xs: 4, md: 8 },
          alignItems: "center",
        }}
      >
        <Box>
          <Typography variant="h2">{t("features.measure.title")}</Typography>
          <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.0625rem", maxWidth: "54ch" }}>
            {t("features.measure.body")}
          </Typography>
          <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.0625rem", maxWidth: "54ch" }}>
            {t("features.measure.review")}
          </Typography>
        </Box>
        <Box sx={{ border: 1, borderColor: "text.primary", bgcolor: "background.paper", p: { xs: 2, sm: 3 } }}>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
            {t("features.measure.onDrawing")}
          </Typography>
          <Box
            sx={{
              display: "inline-block",
              px: 1.5,
              py: 0.75,
              mb: 2.5,
              border: 1,
              borderColor: elementColors.footing,
              color: elementColors.footing,
              fontFamily: fontMono,
              fontSize: "0.9375rem",
              fontWeight: 600,
            }}
          >
            <bdi>F1 2000×2000×600, T16@150 B.W.</bdi>
          </Box>
          <Box component="dl" sx={{ m: 0 }}>
            <Line label={t("features.measure.count")}>12</Line>
            <Line label={t("features.measure.volume")}>12 × 2.0 × 2.0 × 0.6 m</Line>
            <Line label={t("features.measure.concrete")} strong>
              {quantity("footings")} m³
            </Line>
            <Line label={t("features.measure.bars")}>12 × 2 × 14 × 1.90 m</Line>
            <Line label={t("features.measure.barWeight")}>16² / 162.2 kg/m</Line>
            <Line label={t("features.measure.steel")} strong>
              {quantity("rebar")} t
            </Line>
          </Box>
        </Box>
      </Box>
    </SectionWrapper>
  );
};

export default MeasureSection;
