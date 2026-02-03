import { Box, Card, CardContent, Typography } from "@mui/material";
import { ReactNode } from "react";
import { primaryColor } from "src/application/shared/themes";

interface FeatureCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  variant?: "default" | "highlighted";
}

const FeatureCard = ({
  icon,
  title,
  description,
  variant = "default",
}: FeatureCardProps) => {
  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        transition: "all 0.3s ease",
        borderColor: variant === "highlighted" ? primaryColor : "divider",
        borderWidth: variant === "highlighted" ? 2 : 1,
        "&:hover": {
          transform: "translateY(-4px)",
          boxShadow: 3,
          borderColor: primaryColor,
        },
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 56,
            height: 56,
            borderRadius: 2,
            bgcolor: `${primaryColor}15`,
            color: primaryColor,
            mb: 2,
            "& svg": {
              fontSize: 28,
            },
          }}
        >
          {icon}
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
          color="text.secondary"
          sx={{ lineHeight: 1.6 }}
        >
          {description}
        </Typography>
      </CardContent>
    </Card>
  );
};

export default FeatureCard;
