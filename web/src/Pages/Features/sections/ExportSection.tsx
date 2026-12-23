import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { Fact, FactList, SectionWrapper } from "src/components/shared/LandingSections";

const ExportSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="export" background="paper">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 4fr) minmax(0, 8fr)" },
          gap: { xs: 4, md: 8 },
        }}
      >
        <Box>
          <Typography variant="h2">{t("features.export.title")}</Typography>
          <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.0625rem" }}>
            {t("features.export.subtitle")}
          </Typography>
        </Box>
        <FactList items={t("features.export.items", { returnObjects: true }) as Fact[]} />
      </Box>
    </SectionWrapper>
  );
};

export default ExportSection;
