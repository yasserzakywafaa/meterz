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
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";

const HowItWorksSection = () => {
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const steps = [
    {
      icon: <CloudUploadIcon />,
      title: "Upload",
      description:
        "Upload your DWG or DXF drawings. Single files or bulk upload multiple drawings at once.",
    },
    {
      icon: <AutoFixHighIcon />,
      title: "Process",
      description:
        "Our AI analyzes your drawings and automatically extracts concrete and steel quantities.",
    },
    {
      icon: <DownloadIcon />,
      title: "Export",
      description:
        "Download your complete Bill of Quantities ready for tender submission.",
    },
  ];

  return (
    <SectionWrapper id="how-it-works" background="alternate">
      <SectionTitle
        title="Three Simple Steps to Your BOQ"
        subtitle="From drawing upload to complete Bill of Quantities in minutes"
      />

      <Grid container spacing={4} sx={{ mb: 6 }}>
        {steps.map((step, index) => (
          <Grid key={step.title} size={{ xs: 12, md: 4 }}>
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
          onClick={handleToggleLoginModal}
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
