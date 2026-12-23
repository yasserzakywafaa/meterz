import { Box, Typography } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FAQAccordion,
} from "src/components/shared/LandingSections";
import type { FAQItem } from "src/components/shared/LandingSections";
import { useTranslation } from "react-i18next";

const BulletList = ({ items }: { items: string[] }) => (
  <Box component="ul" sx={{ m: 0, mb: 5, paddingInlineStart: 2.5, maxWidth: "72ch" }}>
    {items.map((item) => (
      <Typography component="li" key={item} sx={{ mb: 1, color: "text.secondary" }}>
        {item}
      </Typography>
    ))}
  </Box>
);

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

      <Typography variant="h5" component="h3" sx={{ mb: 2 }}>
        {t("howItWorks.tipsFaq.proTips")}
      </Typography>

      <BulletList items={proTips} />

      <Typography variant="h5" component="h3" sx={{ mb: 2 }}>
        {t("howItWorks.tipsFaq.commonMistakes")}
      </Typography>

      <BulletList items={commonMistakes} />

      <Typography variant="h5" component="h3" sx={{ mb: 2 }}>
        {t("howItWorks.tipsFaq.faqTitle")}
      </Typography>

      <FAQAccordion items={faqItems} />
    </SectionWrapper>
  );
};

export default TipsFAQSection;
