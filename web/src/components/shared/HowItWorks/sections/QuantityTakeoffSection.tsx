import { Typography } from "@mui/material";
import { Fact, FactList, SectionWrapper, SectionTitle, StepList } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { useTranslation } from "react-i18next";

const QuantityTakeoffSection = () => {
  const { t } = useTranslation("page");

  return (
    <SectionWrapper id="quantity-takeoff" background="paper" spacing="compact">
      <SectionTitle
        title={t("howItWorks.quantityTakeoff.title")}
        subtitle={t("howItWorks.quantityTakeoff.subtitle")}
        titleVariant="h3"
      />
      {/* The same list as on the home page, so the supported formats are stated in one place. */}
      <FactList items={t("features.formats.items", { returnObjects: true }) as Fact[]} />
      <Typography variant="h5" component="h3" sx={{ mt: 5, mb: 2 }}>
        {t("howItWorks.quantityTakeoff.howToUpload")}
      </Typography>
      <StepList steps={t("howItWorks.quantityTakeoff.uploadSteps", { returnObjects: true }) as string[]} />
      <Typography variant="h5" component="h3" sx={{ mt: 5, mb: 2 }}>
        {t("howItWorks.quantityTakeoff.whatGetsExtracted")}
      </Typography>
      <FactList items={t("howItWorks.quantityTakeoff.extracted", { returnObjects: true }) as Fact[]} />
      <ConceptExplainer title={t("howItWorks.quantityTakeoff.measuring.title")}>
        {t("howItWorks.quantityTakeoff.measuring.body")}
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">{t("howItWorks.quantityTakeoff.proTip")}</InfoCallout>
      <InfoCallout variant="warning">{t("howItWorks.quantityTakeoff.warning")}</InfoCallout>
    </SectionWrapper>
  );
};

export default QuantityTakeoffSection;
