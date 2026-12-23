import { Box, Typography } from "@mui/material";

interface SectionTitleProps {
  title: string;
  subtitle?: string;
  titleVariant?: "h2" | "h3";
}

const SectionTitle = ({ title, subtitle, titleVariant = "h2" }: SectionTitleProps) => (
  <Box sx={{ mb: titleVariant === "h2" ? { xs: 3.5, md: 5 } : 3 }}>
    <Typography variant={titleVariant} component="h2" sx={{ maxWidth: titleVariant === "h2" ? "22ch" : "none" }}>
      {title}
    </Typography>
    {subtitle && (
      <Typography sx={{ mt: 1.5, color: "text.secondary", fontSize: "1.0625rem", maxWidth: "62ch" }}>
        {subtitle}
      </Typography>
    )}
  </Box>
);

export default SectionTitle;
