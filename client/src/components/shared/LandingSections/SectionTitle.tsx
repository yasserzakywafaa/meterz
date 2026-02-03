import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";

interface SectionTitleProps {
  title: string;
  subtitle?: string;
  align?: "left" | "center" | "right";
  titleVariant?: "h2" | "h3" | "h4";
  children?: ReactNode;
}

const SectionTitle = ({
  title,
  subtitle,
  align = "center",
  titleVariant = "h2",
  children,
}: SectionTitleProps) => {
  return (
    <Box
      sx={{
        textAlign: align,
        mb: { xs: 4, sm: 6 },
      }}
    >
      <Typography
        variant={titleVariant}
        component={titleVariant}
        sx={{
          fontWeight: 700,
          fontSize: {
            xs: titleVariant === "h2" ? "1.75rem" : "1.5rem",
            sm: titleVariant === "h2" ? "2.5rem" : "2rem",
          },
          mb: subtitle || children ? 2 : 0,
        }}
      >
        {title}
      </Typography>
      {subtitle && (
        <Typography
          variant="body1"
          color="text.secondary"
          sx={{
            maxWidth: align === "center" ? 700 : "none",
            mx: align === "center" ? "auto" : 0,
            fontSize: { xs: "1rem", sm: "1.125rem" },
          }}
        >
          {subtitle}
        </Typography>
      )}
      {children}
    </Box>
  );
};

export default SectionTitle;
