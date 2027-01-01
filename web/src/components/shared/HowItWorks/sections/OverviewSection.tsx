import { Box, Button, Container, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { SceneHead } from "src/components/shared/Scene";
import { routes } from "src/application/routes";
import { WorkflowStepper } from "../components";
import { useTranslation } from "react-i18next";

/** `publicPage`: opens with the animated head; inside the dashboard the text is enough. */
const OverviewSection = ({ publicPage = false }: { publicPage?: boolean }) => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();

  const steps = (
    <>
      <WorkflowStepper />
      <Box sx={{ mt: 4 }}>
        <Button variant="contained" size="large" onClick={() => navigate(routes.dashboard.projects.create)}>
          {t("howItWorks.overview.startFirstProject")}
        </Button>
      </Box>
    </>
  );

  if (publicPage) {
    return (
      <section id="overview">
        <SceneHead
          scene="workflow"
          component="div"
          labels={["overview.steps.0", "tabs.quantityTakeoff", "tabs.descriptions", "tabs.pricing", "tabs.analysisExport"].map((key) => t(`howItWorks.${key}`))}
        >
          <Typography variant="h1">{t("howItWorks.overview.title")}</Typography>
          <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.125rem", maxWidth: "52ch" }}>
            {t("howItWorks.overview.description")}
          </Typography>
        </SceneHead>
        <Container maxWidth="lg" sx={{ pt: { xs: 4, md: 1 }, pb: { xs: 5, md: 7 } }}>
          {steps}
        </Container>
      </section>
    );
  }

  return (
    <SectionWrapper id="overview" spacing="compact">
      <SectionTitle title={t("howItWorks.overview.title")} subtitle={t("howItWorks.overview.description")} />
      {steps}
    </SectionWrapper>
  );
};

export default OverviewSection;
