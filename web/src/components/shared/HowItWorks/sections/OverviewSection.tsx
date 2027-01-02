import { Box, Button, Container, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { SceneHead } from "src/components/shared/Scene";
import { routes } from "src/application/routes";
import { WorkflowStepper } from "../components";
import { useTranslation } from "react-i18next";

/** `publicPage`: opens with the animated head; inside the dashboard the text is enough. */
const OverviewSection = ({ publicPage = false }: { publicPage?: boolean }) => {
  const { t } = useTranslation("page");

  const steps = (
    <>
      <WorkflowStepper />
      <Box sx={{ mt: 4, display: "flex", flexWrap: "wrap", gap: 1.5 }}>
        <Button component={Link} to={routes.dashboard.projects.create} variant="contained" size="large">
          {t("howItWorks.overview.start")}
        </Button>
        {publicPage && (
          <Button component={Link} to={routes.demo} variant="outlined" size="large">
            {t("howItWorks.overview.demo")}
          </Button>
        )}
      </Box>
    </>
  );

  if (publicPage) {
    return (
      <section id="overview">
        <SceneHead
          scene="workflow"
          component="div"
          labels={t("howItWorks.overview.stations", { returnObjects: true }) as string[]}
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
