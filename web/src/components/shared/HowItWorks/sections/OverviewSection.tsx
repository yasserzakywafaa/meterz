import { Box, Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { routes } from "src/application/routes";
import { WorkflowStepper } from "../components";
import { useTranslation } from "react-i18next";

const OverviewSection = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();

  return (
    <SectionWrapper id="overview" spacing="compact">
      <SectionTitle title={t("howItWorks.overview.title")} subtitle={t("howItWorks.overview.description")} />
      <WorkflowStepper />
      <Box sx={{ mt: 4 }}>
        <Button variant="contained" size="large" onClick={() => navigate(routes.dashboard.projects.create)}>
          {t("howItWorks.overview.startFirstProject")}
        </Button>
      </Box>
    </SectionWrapper>
  );
};

export default OverviewSection;
