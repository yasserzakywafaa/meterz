import { Box, Button, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { routes } from "src/application/routes";
import { InfoCallout, WorkflowStepper } from "../components";
import { useTranslation } from "react-i18next";

const OverviewSection = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();

  return (
    <SectionWrapper id="overview" spacing="compact">
      <SectionTitle
        title={t("howItWorks.overview.title")}
        subtitle={t("howItWorks.overview.subtitle")}
        titleVariant="h3"
      />
      <Typography
        variant="body1"
        sx={{
          color: "text.secondary",
          textAlign: "center",
          maxWidth: 800,
          mx: "auto",
          mb: 5,
        }}
      >
        {t("howItWorks.overview.description")}
      </Typography>
      <WorkflowStepper />
      <Box sx={{ mt: 4 }}>
        <InfoCallout variant="pro-tip">
          {t("howItWorks.overview.proTip")}
        </InfoCallout>
      </Box>
      <Box sx={{ textAlign: "center", mt: 4 }}>
        <Button
          variant="contained"
          size="large"
          onClick={() => navigate(routes.dashboard.projects.create)}
          sx={{ textTransform: "none", fontWeight: 600, px: 4 }}
        >
          {t("howItWorks.overview.startFirstProject")}
        </Button>
      </Box>
    </SectionWrapper>
  );
};

export default OverviewSection;
