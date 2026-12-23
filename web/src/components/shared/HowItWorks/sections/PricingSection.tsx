import { Box, Typography } from "@mui/material";
import { SectionWrapper, SectionTitle, StepList } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { useTranslation } from "react-i18next";

const PricingSection = () => {
  const { t } = useTranslation("page");
  const parts = ["materialRate", "laborRate", "plantRate", "contingency"].map((key) => t(`howItWorks.pricing.${key}`));

  return (
    <SectionWrapper id="pricing" spacing="compact">
      <SectionTitle
        title={t("howItWorks.pricing.title")}
        subtitle={t("howItWorks.pricing.subtitle")}
        titleVariant="h3"
      />
      <Typography
        sx={{ py: 2, mb: 5, borderBlock: 1, borderColor: "borderStrong", fontSize: { xs: "1.0625rem", md: "1.25rem" }, fontWeight: 500 }}
      >
        {parts.join(" + ")} ={" "}
        <Box component="strong" sx={{ color: "primary.main" }}>
          {t("howItWorks.pricing.unitRate")}
        </Box>
      </Typography>
      <Typography variant="h5" component="h3" sx={{ mb: 2 }}>
        {t("howItWorks.pricing.howPricingWorks")}
      </Typography>
      <StepList steps={t("howItWorks.pricing.steps", { returnObjects: true }) as string[]} />
      <ConceptExplainer title={t("howItWorks.pricing.rateBuildup.title")}>
        {t("howItWorks.pricing.rateBuildup.body")}
      </ConceptExplainer>
      <ConceptExplainer title={t("howItWorks.pricing.livePricing.title")}>
        {t("howItWorks.pricing.livePricing.body")}
      </ConceptExplainer>
      <InfoCallout variant="warning">{t("howItWorks.pricing.warning")}</InfoCallout>
    </SectionWrapper>
  );
};

export default PricingSection;
