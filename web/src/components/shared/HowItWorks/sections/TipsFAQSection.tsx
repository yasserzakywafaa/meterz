import { Box, Typography } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FAQAccordion,
} from "src/components/shared/LandingSections";
import type { FAQItem } from "src/components/shared/LandingSections";
import { InfoCallout } from "../components";
import { useTranslation } from "react-i18next";

const TipsFAQSection = () => {
  const { t } = useTranslation("page");
  const proTips = t("howItWorks.tipsFaq.proTipsList", {
    returnObjects: true,
  }) as string[];
  const commonMistakes = t("howItWorks.tipsFaq.commonMistakesList", {
    returnObjects: true,
  }) as string[];
  const faqItems = t("howItWorks.tipsFaq.faqItems", {
    returnObjects: true,
  }) as FAQItem[];

  return (
    <SectionWrapper id="tips-faq" spacing="compact">
      <SectionTitle
        title={t("howItWorks.tipsFaq.title")}
        subtitle={t("howItWorks.tipsFaq.subtitle")}
        titleVariant="h3"
      />

      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.tipsFaq.proTips")}
      </Typography>

      <Box sx={{ mb: 4 }}>
        {proTips.map((tip, i) => (
          <InfoCallout key={i} variant="pro-tip">
            {tip}
          </InfoCallout>
        ))}
      </Box>

      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.tipsFaq.commonMistakes")}
      </Typography>

      <Box sx={{ mb: 5 }}>
        {commonMistakes.map((mistake, i) => (
          <InfoCallout key={i} variant="warning">
            {mistake}
          </InfoCallout>
        ))}
      </Box>

      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.tipsFaq.faqTitle")}
      </Typography>

      <FAQAccordion items={faqItems} />
    </SectionWrapper>
  );
};

export default TipsFAQSection;
