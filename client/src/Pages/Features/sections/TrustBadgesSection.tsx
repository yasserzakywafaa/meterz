import { Box, Typography } from "@mui/material";

import GroupsIcon from "@mui/icons-material/Groups";
import SpeedIcon from "@mui/icons-material/Speed";
import { SectionWrapper } from "src/components/shared/LandingSections";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { primaryColor } from "src/application/shared/themes";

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
        textAlign: "center"
      }}>
      {label}
    </Typography>
  </Box>
);

const TrustBadgesSection = () => {
  const stats = [
    {
      icon: <UploadFileIcon />,
      value: "DWG & DXF",
      label: "Drawing Formats Supported",
    },
    {
      icon: <GroupsIcon />,
      value: "Teams",
      label: "Shared Workspace Collaboration",
    },
    {
      icon: <SpeedIcon />,
      value: "Minutes",
      label: "From Upload to Tender-Ready BOQ",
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
