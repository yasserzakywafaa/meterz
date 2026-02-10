import { Box, Typography, useTheme } from "@mui/material";
import {
  SectionTitle,
  SectionWrapper,
} from "src/components/shared/LandingSections";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CurrencyExchangeIcon from "@mui/icons-material/CurrencyExchange";
import DescriptionIcon from "@mui/icons-material/Description";
import DynamicFeedIcon from "@mui/icons-material/DynamicFeed";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import GroupsIcon from "@mui/icons-material/Groups";
import PriceCheckIcon from "@mui/icons-material/PriceCheck";
import { ReactNode } from "react";
import TableChartIcon from "@mui/icons-material/TableChart";

interface FeatureRowProps {
  index: number;
  icon: ReactNode;
  title: string;
  description: string;
}

const FeatureRow = ({ index, icon, title, description }: FeatureRowProps) => {
  const theme = useTheme();

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        alignItems: { xs: "stretch", md: "center" },
        gap: { xs: 2, md: 4 },
        mb: { xs: 6, md: 8 },
        "&:last-of-type": { mb: 0 },
      }}
    >
      {/* Timeline node */}
      <Box
        sx={{
          flex: { md: "0 0 120px" },
          display: "flex",
          alignItems: "center",
          justifyContent: { xs: "flex-start", md: "flex-start" },
          pl: { md: 0 },
        }}
      >
        <Box
          sx={{
            position: "relative",
            width: { xs: 48, md: 56 },
            height: { xs: 48, md: 56 },
            borderRadius: "50%",
            border: `3px solid ${theme.palette.primary.main}`,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.palette.primary.main,
            fontWeight: 700,
            fontSize: { xs: "0.875rem", md: "1rem" },
            zIndex: 1,
          }}
        >
          {String(index + 1).padStart(2, "0")}
        </Box>
      </Box>

      {/* Content */}
      <Box
        sx={{
          flex: 1,
          display: "flex",
          gap: 2,
          alignItems: "flex-start",
        }}
      >
        <Box
          sx={{
            flexShrink: 0,
            width: 56,
            height: 56,
            bgcolor: "action.hover",
            border: `1px solid ${theme.palette.divider}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.palette.primary.main,
            "& .MuiSvgIcon-root": { fontSize: 28 },
          }}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="h6"
            component="h3"
            sx={{
              fontWeight: 700,
              mb: 1,
              fontSize: { xs: "1.125rem", sm: "1.25rem" },
            }}
          >
            {title}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              lineHeight: 1.6,
              fontSize: { xs: "0.875rem", sm: "0.9375rem" },
            }}
          >
            {description}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

const FeaturesGridSection = () => {
  const features = [
    {
      icon: <DescriptionIcon />,
      title: "DWG & DXF Support",
      description:
        "Upload AutoCAD DWG and DXF files directly. Process single files or ZIP archives containing multiple drawings for bulk extraction.",
    },
    {
      icon: <AutoAwesomeIcon />,
      title: "AI-Generated Descriptions",
      description:
        "AI writes SMM-compliant descriptions for every BOQ line item using your project context — location, discipline, and measurement standard.",
    },
    {
      icon: <PriceCheckIcon />,
      title: "AI Rate Filling",
      description:
        "Automatically fill unit rates for your BOQ items using your configured price sources and resource library. Review and adjust before finalizing.",
    },
    {
      icon: <DynamicFeedIcon />,
      title: "Bulk Processing",
      description:
        "Process hundreds of drawings at once. Upload a ZIP archive and Metriz aggregates quantities across all files into one comprehensive BOQ.",
    },
    {
      icon: <GroupsIcon />,
      title: "Team Workspaces",
      description:
        "Create a workspace for your company. Invite colleagues with a simple join code. Everyone sees and works on the same projects.",
    },
    {
      icon: <TableChartIcon />,
      title: "Editable BOQ Table",
      description:
        "Edit quantities, descriptions, and rates directly in the table. Add or remove rows. Track unsaved changes with real-time budget and variance indicators.",
    },
    {
      icon: <CurrencyExchangeIcon />,
      title: "Multi-Currency & Budget Tracking",
      description:
        "Set your project currency (EGP, USD, EUR, GBP). Define budgets and track variance with Pareto analysis of top cost items.",
    },
    {
      icon: <FileDownloadIcon />,
      title: "Professional Exports",
      description:
        "Export as Excel spreadsheet, detailed Tender Pack, or PDF. Every format is ready for tender submission or client review.",
    },
  ];

  return (
    <SectionWrapper id="features">
      <SectionTitle
        title="Everything You Need for Faster Tendering"
        subtitle="Powerful features designed for quantity surveyors and construction teams"
      />

      <Box
        sx={{
          position: "relative",
          "&::before": {
            content: '""',
            position: "absolute",
            left: { md: 28 },
            top: 28,
            bottom: 28,
            width: 2,
            bgcolor: "divider",
            display: { xs: "none", md: "block" },
          },
        }}
      >
        {features.map((feature, index) => (
          <FeatureRow
            key={feature.title}
            index={index}
            icon={feature.icon}
            title={feature.title}
            description={feature.description}
          />
        ))}
      </Box>
    </SectionWrapper>
  );
};

export default FeaturesGridSection;
