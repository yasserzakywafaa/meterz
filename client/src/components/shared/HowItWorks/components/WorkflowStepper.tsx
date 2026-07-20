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
import { useTranslation } from "react-i18next";

interface WorkflowStep {
  label: string;
  icon: ReactNode;
  sectionId: string;
}

const STEP_ICONS: ReactNode[] = [
  <AddCircleOutlineOutlined />,
  <Settings />,
  <Inventory2 />,
  <CloudUpload />,
  <AutoFixHigh />,
  <PriceCheck />,
  <Analytics />,
  <FileDownload />,
];

const SECTION_IDS = [
  "project-setup",
  "project-setup",
  "project-setup",
  "quantity-takeoff",
  "smart-mapper",
  "pricing",
  "analysis-export",
  "analysis-export",
];

const WorkflowStepper = () => {
  const { t } = useTranslation("page");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const stepLabels = t("howItWorks.overview.steps", {
    returnObjects: true,
  }) as string[];

  const steps: WorkflowStep[] = stepLabels.map((label, index) => ({
    label,
    icon: STEP_ICONS[index],
    sectionId: SECTION_IDS[index],
  }));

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
