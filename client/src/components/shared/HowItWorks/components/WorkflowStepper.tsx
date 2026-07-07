import {
  AddCircleOutlineOutlined,
  Analytics,
  AutoFixHigh,
  CloudUpload,
  FileDownload,
  Inventory2,
  PriceCheck,
  Settings,
} from "@mui/icons-material";
import {
  Box,
  Step,
  StepLabel,
  Stepper,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { ReactNode } from "react";
import { primaryColor } from "src/application/shared/themes";

interface WorkflowStep {
  label: string;
  icon: ReactNode;
  sectionId: string;
}

const steps: WorkflowStep[] = [
  { label: "Create Project", icon: <AddCircleOutlineOutlined />, sectionId: "project-setup" },
  { label: "Configure Settings", icon: <Settings />, sectionId: "project-setup" },
  { label: "Set Up Resources", icon: <Inventory2 />, sectionId: "project-setup" },
  { label: "Upload Drawings", icon: <CloudUpload />, sectionId: "quantity-takeoff" },
  { label: "Smart Mapper", icon: <AutoFixHigh />, sectionId: "smart-mapper" },
  { label: "Pricing", icon: <PriceCheck />, sectionId: "pricing" },
  { label: "Financial Advisor", icon: <Analytics />, sectionId: "analysis-export" },
  { label: "Export", icon: <FileDownload />, sectionId: "analysis-export" },
];

const WorkflowStepper = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const handleStepClick = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <Stepper
      alternativeLabel={!isMobile}
      orientation={isMobile ? "vertical" : "horizontal"}
      activeStep={-1}
      sx={{
        "& .MuiStepConnector-line": {
          borderColor: `${primaryColor}40`,
        },
      }}
    >
      {steps.map((step, index) => (
        <Step key={step.label} completed={false}>
          <StepLabel
            onClick={() => handleStepClick(step.sectionId)}
            sx={{ cursor: "pointer" }}
            StepIconComponent={() => (
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  bgcolor: `${primaryColor}15`,
                  color: primaryColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  "& svg": { fontSize: 22 },
                  transition: "all 0.2s ease",
                  "&:hover": {
                    bgcolor: `${primaryColor}30`,
                    transform: "scale(1.1)",
                  },
                }}
              >
                {step.icon}
                <Typography
                  sx={{
                    position: "absolute",
                    top: -6,
                    right: -6,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    bgcolor: primaryColor,
                    color: "white",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "0.65rem",
                  }}
                >
                  {index + 1}
                </Typography>
              </Box>
            )}
          >
            <Typography
              variant="caption"
              sx={{
                fontWeight: 500,
                cursor: "pointer",
                "&:hover": { color: primaryColor },
              }}
            >
              {step.label}
            </Typography>
          </StepLabel>
        </Step>
      ))}
    </Stepper>
  );
};

export default WorkflowStepper;
