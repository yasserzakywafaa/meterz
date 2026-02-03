import { Box, Typography } from "@mui/material";

import BusinessIcon from "@mui/icons-material/Business";
import FolderOpenIcon from "@mui/icons-material/FolderOpen";
import { SectionWrapper } from "src/components/shared/LandingSections";
import VerifiedIcon from "@mui/icons-material/Verified";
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
      color="text.secondary"
      sx={{ textAlign: "center" }}
    >
      {label}
    </Typography>
  </Box>
);

const TrustBadgesSection = () => {
  const stats = [
    {
      icon: <FolderOpenIcon />,
      value: "500+",
      label: "Projects Generated",
    },
    {
      icon: <BusinessIcon />,
      value: "50+",
      label: "Companies Trust Us",
    },
    {
      icon: <VerifiedIcon />,
      value: "99%",
      label: "Accuracy Rate",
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
        {stats.map((stat, index) => (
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
