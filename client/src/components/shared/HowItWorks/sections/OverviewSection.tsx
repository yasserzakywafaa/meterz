import { Box, Button, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { routes } from "src/application/routes";
import { InfoCallout, WorkflowStepper } from "../components";

const OverviewSection = () => {
  const navigate = useNavigate();

  return (
    <SectionWrapper id="overview" spacing="compact">
      <SectionTitle
        title="How Meterz Works"
        subtitle="From drawings to tender-ready BOQ in 8 steps"
        titleVariant="h3"
      />
      <Typography
        variant="body1"
        sx={{
          color: "text.secondary",
          textAlign: "center",
          maxWidth: 800,
          mx: "auto",
          mb: 5
        }}>
        Meterz automates the Bill of Quantities workflow. Upload your CAD drawings,
        and AI handles descriptions, pricing, and analysis — giving you a tender-ready
        BOQ in minutes instead of days.
      </Typography>
      <WorkflowStepper />
      <Box sx={{ mt: 4 }}>
        <InfoCallout variant="pro-tip">
          Traditional BOQ creation takes 3–5 days of manual measurement and data entry.
          With Meterz, a typical project goes from DWG files to a priced, exportable
          tender pack in under 30 minutes.
        </InfoCallout>
      </Box>
      <Box sx={{ textAlign: "center", mt: 4 }}>
        <Button
          variant="contained"
          size="large"
          onClick={() => navigate(routes.dashboard.projects.create)}
          sx={{ textTransform: "none", fontWeight: 600, px: 4 }}
        >
          Start Your First Project
        </Button>
      </Box>
    </SectionWrapper>
  );
};

export default OverviewSection;
