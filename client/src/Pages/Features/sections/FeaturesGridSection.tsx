import { Box, Typography, useTheme } from "@mui/material";
import {
  SectionTitle,
  SectionWrapper,
} from "src/components/shared/LandingSections";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import DescriptionIcon from "@mui/icons-material/Description";
import DynamicFeedIcon from "@mui/icons-material/DynamicFeed";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import FolderSpecialIcon from "@mui/icons-material/FolderSpecial";
import { ReactNode } from "react";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";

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
            borderRadius: 2,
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
      title: "DWG/DXF Support",
      description:
        "Upload AutoCAD DWG and DXF files directly. No conversion needed. Supports all modern AutoCAD versions.",
    },
    {
      icon: <AutoAwesomeIcon />,
      title: "AI-Powered Extraction",
      description:
        "Intelligent quantity detection using machine learning. Automatically identifies concrete, steel, and materials.",
    },
    {
      icon: <DynamicFeedIcon />,
      title: "Bulk Processing",
      description:
        "Process multiple drawings simultaneously. Upload ZIP archives or individual files for batch processing.",
    },
    {
      icon: <FileDownloadIcon />,
      title: "BOQ Export",
      description:
        "Export your Bill of Quantities in professional formats. Ready for tender submission and cost estimation.",
    },
    {
      icon: <FolderSpecialIcon />,
      title: "Project Management",
      description:
        "Organize drawings by tender, project, or discipline. Track all your quantity takeoffs in one place.",
    },
    {
      icon: <VerifiedUserIcon />,
      title: "Accuracy Validation",
      description:
        "Cross-reference and validate quantities. Review detailed breakdowns before finalizing your BOQ.",
    },
  ];

  return (
    <SectionWrapper id="features">
      <SectionTitle
        title="Everything You Need for Faster Takeoffs"
        subtitle="Powerful features designed for construction professionals"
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
