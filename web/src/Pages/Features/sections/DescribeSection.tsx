import { Box, Button, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";

const STANDARDS = ["NRM2", "CESMM4"] as const;

/** The raw takeoff line and the suggested wording in the chosen measurement standard. */
const DescribeSection = () => {
  const { t } = useTranslation("page");
  const [standard, setStandard] = useState<(typeof STANDARDS)[number]>("NRM2");
  const label = { color: "text.secondary", fontSize: "0.875rem", mb: 0.75 } as const;

  return (
    <SectionWrapper id="descriptions" background="paper">
      <SectionTitle title={t("features.describe.title")} subtitle={t("features.describe.subtitle")} />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 4fr) minmax(0, 7fr)" },
          columnGap: { md: 8 },
          rowGap: 4,
          borderTop: 1,
          borderColor: "borderStrong",
          pt: 3,
        }}
      >
        <Box>
          <Typography sx={label}>{t("features.describe.before")}</Typography>
          <Typography sx={{ fontSize: "1.125rem" }}>{t("features.describe.beforeText")}</Typography>
          <Typography sx={{ ...label, mt: 3 }}>{t("features.describe.standard")}</Typography>
          <Box sx={{ display: "flex", gap: 1 }}>
            {STANDARDS.map((item) => (
              <Button
                key={item}
                size="small"
                variant={item === standard ? "contained" : "outlined"}
                aria-pressed={item === standard}
                onClick={() => setStandard(item)}
              >
                {item}
              </Button>
            ))}
          </Box>
        </Box>
        <Box>
          <Typography sx={label}>{t("features.describe.after")}</Typography>
          <Typography
            aria-live="polite"
            sx={{ fontSize: { xs: "1.25rem", md: "1.625rem" }, lineHeight: 1.4, fontWeight: 500, minHeight: { md: "5.6em" }, maxWidth: "38ch" }}
          >
            {t(`features.describe.example.${standard}`)}
          </Typography>
          <Typography variant="body2" sx={{ mt: 2, color: "text.secondary" }}>
            {t("features.describe.control")}
          </Typography>
        </Box>
      </Box>
    </SectionWrapper>
  );
};

export default DescribeSection;
