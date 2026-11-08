import { Box, Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FAQAccordion,
  FAQItem,
} from "src/components/shared/LandingSections";
import { useTranslation } from "react-i18next";

const FAQSection = () => {
  const { t } = useTranslation("page");
  const faqs = t("features.faq.items", { returnObjects: true }) as FAQItem[];

  return (
    <SectionWrapper id="faq" background="alternate">
      <SectionTitle
        title={t("features.faq.title")}
        subtitle={t("features.faq.subtitle")}
      />
      <Grid container sx={{ justifyContent: "center" }}>
        <Grid size={{ xs: 12, md: 10, lg: 8 }}>
          <Box>
            <FAQAccordion items={faqs} defaultExpanded={0} />
          </Box>
        </Grid>
      </Grid>
    </SectionWrapper>
  );
};

export default FAQSection;
