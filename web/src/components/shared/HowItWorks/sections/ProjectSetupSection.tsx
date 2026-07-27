import { AddCircleOutlineOutlined, Inventory2, Settings } from "@mui/icons-material";
import { Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  StepCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";

const STEP_ICONS: ReactNode[] = [
  <AddCircleOutlineOutlined />,
  <Settings />,
  <Inventory2 />,
];

const ProjectSetupSection = () => {
  const { t } = useTranslation("page");
  const steps = (
    t("howItWorks.projectSetup.steps", { returnObjects: true }) as Array<{
      title: string;
      description: string;
    }>
  ).map((step, index) => ({
    ...step,
    icon: STEP_ICONS[index],
  }));

  return (
    <SectionWrapper id="project-setup" background="alternate" spacing="compact">
      <SectionTitle
        title={t("howItWorks.projectSetup.title")}
        subtitle={t("howItWorks.projectSetup.subtitle")}
        titleVariant="h3"
      />

      <Grid container spacing={4} sx={{ mb: 4 }}>
        {steps.map((step, index) => (
          <Grid key={step.title} size={{ xs: 12, sm: 6, md: 4 }}>
            <StepCard
              stepNumber={index + 1}
              icon={step.icon}
              title={step.title}
              description={step.description}
            />
          </Grid>
        ))}
      </Grid>

      <ConceptExplainer title={t("howItWorks.projectSetup.concepts.smm.title")}>
        <Trans
          i18nKey="howItWorks.projectSetup.concepts.smm.body"
          ns="page"
          components={{ strong: <strong /> }}
        />
      </ConceptExplainer>

      <ConceptExplainer title={t("howItWorks.projectSetup.concepts.priceUrls.title")}>
        {t("howItWorks.projectSetup.concepts.priceUrls.body")}
      </ConceptExplainer>

      <ConceptExplainer title={t("howItWorks.projectSetup.concepts.riskProfile.title")}>
        {t("howItWorks.projectSetup.concepts.riskProfile.body")}
      </ConceptExplainer>

      <InfoCallout variant="pro-tip">
        {t("howItWorks.projectSetup.proTip")}
      </InfoCallout>

      <InfoCallout variant="warning">
        {t("howItWorks.projectSetup.warning")}
      </InfoCallout>
    </SectionWrapper>
  );
};

export default ProjectSetupSection;
