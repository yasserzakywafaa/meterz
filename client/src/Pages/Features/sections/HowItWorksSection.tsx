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
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";

const HowItWorksSection = () => {
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const steps = [
    {
      icon: <CloudUploadIcon />,
      title: "Upload Drawings",
      description:
        "Upload your DWG or DXF files — individually or as a ZIP archive. Meterz processes them and extracts quantities automatically.",
    },
    {
      icon: <AutoFixHighIcon />,
      title: "AI Generates Your BOQ",
      description:
        "AI writes SMM-compliant descriptions for each line item and fills unit rates using your configured price sources.",
    },
    {
      icon: <RateReviewIcon />,
      title: "Review & Refine",
      description:
        "Review the generated BOQ in an editable table. Accept, edit, or decline AI suggestions. Track budget and variance in real time.",
    },
    {
      icon: <DownloadIcon />,
      title: "Export & Submit",
      description:
        "Export your final BOQ as Excel, Tender Pack, or PDF — ready for tender submission or cost estimation.",
    },
  ];

  return (
    <SectionWrapper id="how-it-works" background="alternate">
      <SectionTitle
        title="Four Steps to a Tender-Ready BOQ"
        subtitle="From drawing upload to professional tender documents in minutes"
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

      {/* Arrow connectors for desktop */}
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          justifyContent: "center",
          mb: 4,
          mt: -2,
        }}
      >
        {/* Visual arrow indicators would go here if needed */}
      </Box>

      {/* CTA */}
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
          Start Your First Project
        </Button>
      </Box>
    </SectionWrapper>
  );
};

export default HowItWorksSection;
