import { Box, Typography } from "@mui/material";

import GroupsIcon from "@mui/icons-material/Groups";
import SpeedIcon from "@mui/icons-material/Speed";
import { SectionWrapper } from "src/components/shared/LandingSections";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface StatItemProps {
  icon: React.ReactNode;
  value: string;
  label: string;
}

const StatItem = ({ icon, value, label }: StatItemProps) => (
  <Box
    sx={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 1,
      px: { xs: 2, sm: 4 },
    }}
  >
    <Box
      sx={{
        color: primaryColor,
        "& svg": { fontSize: 28 },
      }}
    >
      {icon}
    </Box>
    <Typography
      variant="h4"
      component="span"
      sx={{
        fontWeight: 700,
        fontSize: { xs: "1.5rem", sm: "2rem" },
      }}
    >
      {value}
    </Typography>
    <Typography
      variant="body2"
      sx={{
        color: "text.secondary",
        textAlign: "center",
      }}
    >
      {label}
    </Typography>
  </Box>
);

const TrustBadgesSection = () => {
  const { t } = useTranslation("page");

  const stats = [
    {
      icon: <UploadFileIcon />,
      value: t("features.trustBadges.dwgDxf"),
      label: t("features.trustBadges.drawingFormats"),
    },
    {
      icon: <GroupsIcon />,
      value: t("features.trustBadges.teams"),
      label: t("features.trustBadges.workspaceCollaboration"),
    },
    {
      icon: <SpeedIcon />,
      value: t("features.trustBadges.minutes"),
      label: t("features.trustBadges.uploadToBoq"),
    },
  ];

  return (
    <SectionWrapper spacing="compact" background="alternate">
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          alignItems: "center",
          justifyContent: "space-around",
          gap: { xs: 2, sm: 0 },
        }}
      >
        {stats.map((stat) => (
          <Box
            key={stat.label}
            sx={{
              display: "flex",
              alignItems: "center",
            }}
          >
            <StatItem {...stat} />
          </Box>
        ))}
      </Box>
    </SectionWrapper>
  );
};

export default TrustBadgesSection;
