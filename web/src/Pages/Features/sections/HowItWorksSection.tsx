import { Box, Button, Grid } from "@mui/material";
import {
  SectionTitle,
  SectionWrapper,
  StepCard,
} from "src/components/shared/LandingSections";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import DownloadIcon from "@mui/icons-material/Download";
import RateReviewIcon from "@mui/icons-material/RateReview";
import { ReactNode } from "react";
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { useTranslation } from "react-i18next";

const STEP_ICONS: ReactNode[] = [
  <CloudUploadIcon />,
  <AutoFixHighIcon />,
  <RateReviewIcon />,
  <DownloadIcon />,
];

const HowItWorksSection = () => {
  const { t } = useTranslation("page");
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const steps = (
    t("features.howItWorks.steps", { returnObjects: true }) as Array<{
      title: string;
      description: string;
    }>
  ).map((step, index) => ({
    ...step,
    icon: STEP_ICONS[index],
  }));

  return (
    <SectionWrapper id="how-it-works" background="alternate">
      <SectionTitle
        title={t("features.howItWorks.title")}
        subtitle={t("features.howItWorks.subtitle")}
      />

      <Grid container spacing={4} sx={{ mb: 6 }}>
        {steps.map((step, index) => (
          <Grid key={step.title} size={{ xs: 12, sm: 6, md: 3 }}>
            <StepCard
              stepNumber={index + 1}
              icon={step.icon}
              title={step.title}
              description={step.description}
            />
          </Grid>
        ))}
      </Grid>

      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          justifyContent: "center",
          mb: 4,
          mt: -2,
        }}
      />

      <Box sx={{ textAlign: "center" }}>
        <Button
          variant="contained"
          size="large"
          onClick={() => {
            trackEvent("cta_click", {
              cta: "how_it_works_start_first_project",
              source: "how_it_works",
            });
            trackEvent("login", {
              method: "modal_open",
              source: "how_it_works_cta",
            });
            handleToggleLoginModal();
          }}
          startIcon={<ArrowForwardIcon />}
          sx={{ color: "black" }}
        >
          {t("features.howItWorks.startFirstProject")}
        </Button>
      </Box>
    </SectionWrapper>
  );
};

export default HowItWorksSection;
