import { Fact, FactList, SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { Trans, useTranslation } from "react-i18next";
import { Box } from "@mui/material";

const ProjectSetupSection = () => {
  const { t } = useTranslation("page");

  return (
    <SectionWrapper id="project-setup" background="paper" spacing="compact">
      <SectionTitle
        title={t("howItWorks.projectSetup.title")}
        subtitle={t("howItWorks.projectSetup.subtitle")}
        titleVariant="h3"
      />
      <FactList items={t("howItWorks.projectSetup.steps", { returnObjects: true }) as Fact[]} />
      <Box sx={{ my: 4 }}>
        <ConceptExplainer title={t("howItWorks.projectSetup.concepts.smm.title")}>
          <Trans i18nKey="howItWorks.projectSetup.concepts.smm.body" ns="page" components={{ strong: <strong /> }} />
        </ConceptExplainer>
        <ConceptExplainer title={t("howItWorks.projectSetup.concepts.priceUrls.title")}>
          {t("howItWorks.projectSetup.concepts.priceUrls.body")}
        </ConceptExplainer>
        <ConceptExplainer title={t("howItWorks.projectSetup.concepts.riskProfile.title")}>
          {t("howItWorks.projectSetup.concepts.riskProfile.body")}
        </ConceptExplainer>
      </Box>
      <InfoCallout variant="pro-tip">{t("howItWorks.projectSetup.proTip")}</InfoCallout>
      <InfoCallout variant="warning">{t("howItWorks.projectSetup.warning")}</InfoCallout>
    </SectionWrapper>
  );
};

export default ProjectSetupSection;
