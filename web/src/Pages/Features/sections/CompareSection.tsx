import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";
import { elementColors } from "src/application/shared/themes";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { SAMPLE_COMPARISON } from "src/components/shared/TakeoffSample/sampleTakeoff";

const MAX = Math.max(...SAMPLE_COMPARISON.flatMap((row) => [row.ours, row.client]));

/** Measured quantities next to the client's BOQ, as in the app's "Compare with the client's BOQ". */
const CompareSection = () => {
  const { t } = useTranslation("page");
  const n = useNumberFormat(1);
  const cell = { py: 1.5, px: 1, borderBottom: 1, borderColor: "divider", textAlign: "end", whiteSpace: "nowrap" } as const;
  const head = { ...cell, py: 1, color: "text.secondary", fontWeight: 600, fontSize: "0.8125rem", borderColor: "borderStrong", whiteSpace: "normal" } as const;

  return (
    <SectionWrapper id="compare">
      <SectionTitle title={t("features.compare.title")} subtitle={t("features.compare.subtitle")} scene="compare" />
      <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr>
            <Box component="th" scope="col" sx={{ ...head, textAlign: "start" }}>
              {t("features.compare.element")}
            </Box>
            <Box component="th" scope="col" sx={{ ...head, width: "46%", display: { xs: "none", md: "table-cell" } }} />
            <Box component="th" scope="col" sx={head}>
              {t("features.compare.measured")}
            </Box>
            <Box component="th" scope="col" sx={head}>
              {t("features.compare.client")}
            </Box>
            <Box component="th" scope="col" sx={head}>
              {t("features.compare.difference")}
            </Box>
          </tr>
        </thead>
        <tbody>
          {SAMPLE_COMPARISON.map((row) => {
            const difference = ((row.client - row.ours) / row.ours) * 100;
            const check = Math.abs(difference) > 10;
            return (
              <tr key={row.key}>
                <Box component="th" scope="row" sx={{ ...cell, textAlign: "start", fontWeight: 600 }}>
                  {t(`features.compare.rows.${row.key}`)}
                </Box>
                <Box component="td" aria-hidden sx={{ ...cell, display: { xs: "none", md: "table-cell" } }}>
                  <Box sx={{ height: 8, width: `${(row.ours / MAX) * 100}%`, bgcolor: elementColors[row.element] }} />
                  <Box
                    sx={{
                      mt: "3px",
                      height: 8,
                      width: `${(row.client / MAX) * 100}%`,
                      border: 1,
                      borderColor: elementColors[row.element],
                    }}
                  />
                </Box>
                <Box component="td" sx={cell}>
                  {n(row.ours)}
                </Box>
                <Box component="td" sx={cell}>
                  {n(row.client)}
                </Box>
                <Box component="td" sx={{ ...cell, fontWeight: check ? 600 : 400, color: check ? "error.main" : "text.primary" }}>
                  <bdi>
                    {difference > 0 ? "+" : "−"}
                    {n(Math.abs(difference))}%
                  </bdi>
                </Box>
              </tr>
            );
          })}
        </tbody>
      </Box>
      <Typography variant="body2" sx={{ mt: 2, color: "text.secondary", maxWidth: "68ch" }}>
        {t("features.compare.note")}
      </Typography>
    </SectionWrapper>
  );
};

export default CompareSection;
