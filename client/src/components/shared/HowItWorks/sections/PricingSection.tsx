import { Add as AddIcon, DragHandle } from "@mui/icons-material";
import { Box, Chip, Typography } from "@mui/material";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

const PricingSection = () => {
  const { t } = useTranslation("page");
  const pricingSteps = t("howItWorks.pricing.steps", {
    returnObjects: true,
  }) as string[];

  return (
    <SectionWrapper id="pricing" spacing="compact">
      <SectionTitle
        title={t("howItWorks.pricing.title")}
        subtitle={t("howItWorks.pricing.subtitle")}
        titleVariant="h3"
      />
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          py: 3,
          px: 2,
          mb: 4,
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          bgcolor: "background.paper",
        }}
      >
        <Chip label={t("howItWorks.pricing.materialRate")} variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label={t("howItWorks.pricing.laborRate")} variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label={t("howItWorks.pricing.plantRate")} variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label={t("howItWorks.pricing.contingency")} variant="outlined" sx={{ fontWeight: 600 }} />
        <DragHandle sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip
          label={t("howItWorks.pricing.unitRate")}
          sx={{
            fontWeight: 700,
            bgcolor: primaryColor,
            color: "white",
            borderColor: primaryColor,
          }}
        />
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.pricing.howPricingWorks")}
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {pricingSteps.map((step, i) => (
          <Box component="li" key={i} sx={{ mb: 1.5, pl: 1 }}>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                lineHeight: 1.7,
              }}
            >
              {step}
            </Typography>
          </Box>
        ))}
      </Box>
      <ConceptExplainer title={t("howItWorks.pricing.rateBuildup.title")}>
        {t("howItWorks.pricing.rateBuildup.body")}
      </ConceptExplainer>
      <ConceptExplainer title={t("howItWorks.pricing.livePricing.title")}>
        {t("howItWorks.pricing.livePricing.body")}
      </ConceptExplainer>
      <InfoCallout variant="warning">
        {t("howItWorks.pricing.warning")}
      </InfoCallout>
    </SectionWrapper>
  );
};

export default PricingSection;
