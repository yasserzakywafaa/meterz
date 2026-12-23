import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { FAQAccordion, FAQItem, SectionWrapper } from "src/components/shared/LandingSections";

const FAQSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="faq">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 4fr) minmax(0, 8fr)" },
          gap: { xs: 3, md: 8 },
        }}
      >
        <Typography variant="h2">{t("features.faq.title")}</Typography>
        <FAQAccordion items={t("features.faq.items", { returnObjects: true }) as FAQItem[]} defaultExpanded={0} />
      </Box>
    </SectionWrapper>
  );
};

export default FAQSection;
