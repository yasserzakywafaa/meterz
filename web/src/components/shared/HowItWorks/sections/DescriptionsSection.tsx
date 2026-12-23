import { Box, Typography } from "@mui/material";
import { SectionWrapper, SectionTitle, StepList } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { Trans, useTranslation } from "react-i18next";

const DescriptionsSection = () => {
  const { t } = useTranslation("page");
  const example = (label: string, text: string) => (
    <Box sx={{ borderTop: 1, borderColor: "borderStrong", pt: 1.5 }}>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.5 }}>
        {label}
      </Typography>
      <Typography>{text}</Typography>
    </Box>
  );

  return (
    <SectionWrapper id="descriptions" background="paper" spacing="compact">
      <SectionTitle
        title={t("howItWorks.descriptions.title")}
        subtitle={t("howItWorks.descriptions.subtitle")}
        titleVariant="h3"
      />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 4, mb: 5 }}>
        {example(t("howItWorks.descriptions.beforeLabel"), t("howItWorks.descriptions.beforeExample"))}
        {example(t("howItWorks.descriptions.afterLabel"), t("howItWorks.descriptions.afterExample"))}
      </Box>
      <Typography variant="h5" component="h3" sx={{ mb: 2 }}>
        {t("howItWorks.descriptions.howToUse")}
      </Typography>
      <StepList steps={t("howItWorks.descriptions.usageSteps", { returnObjects: true }) as string[]} />
      <ConceptExplainer title={t("howItWorks.descriptions.nrmVsCesmm.title")}>
        <Trans i18nKey="howItWorks.descriptions.nrmVsCesmm.body" ns="page" components={{ strong: <strong /> }} />
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">{t("howItWorks.descriptions.proTip")}</InfoCallout>
      <InfoCallout variant="note">{t("howItWorks.descriptions.note")}</InfoCallout>
    </SectionWrapper>
  );
};

export default DescriptionsSection;
