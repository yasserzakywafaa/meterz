import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";
import { primaryColor } from "src/application/shared/themes";

interface StepCardProps {
  stepNumber: number;
  icon: ReactNode;
  title: string;
  description: string;
}

const StepCard = ({ stepNumber, icon, title, description }: StepCardProps) => {
  return (
    <Box
      sx={{
        textAlign: "center",
        position: "relative",
        px: 2,
      }}
    >
      {/* Step Number Badge */}
      <Box
        sx={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 80,
          height: 80,
          borderRadius: "50%",
          bgcolor: `${primaryColor}15`,
          color: primaryColor,
          mb: 3,
          "& svg": {
            fontSize: 36,
          },
        }}
      >
        {icon}
        {/* Step Number */}
        <Box
          sx={{
            position: "absolute",
            top: -8,
            right: -8,
            width: 32,
            height: 32,
            borderRadius: "50%",
            bgcolor: primaryColor,
            color: "white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: "0.875rem",
            boxShadow: 2,
          }}
        >
          {stepNumber}
        </Box>
      </Box>
      <Typography
        variant="h6"
        component="h3"
        sx={{
          fontWeight: 600,
          mb: 1,
        }}
      >
        {title}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          lineHeight: 1.6
        }}>
        {description}
      </Typography>
    </Box>
  );
};

export default StepCard;
