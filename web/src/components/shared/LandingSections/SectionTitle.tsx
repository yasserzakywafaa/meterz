import { Box, Typography } from "@mui/material";

import { Scene, SceneName } from "src/components/shared/Scene";

interface SectionTitleProps {
  title: string;
  subtitle?: string;
  titleVariant?: "h2" | "h3";
  /** An animated scene beside the title (below it on small screens). */
  scene?: SceneName;
}

const SectionTitle = ({ title, subtitle, titleVariant = "h2", scene }: SectionTitleProps) => {
  const text = (
    <Box sx={{ mb: scene ? 0 : titleVariant === "h2" ? { xs: 3.5, md: 5 } : 3 }}>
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
  if (!scene) return text;
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
        columnGap: 8,
        rowGap: 3,
        alignItems: "center",
        mb: { xs: 3.5, md: 5 },
      }}
    >
      {text}
      <Box sx={{ height: { xs: 220, md: 260 } }}>
        <Scene name={scene} layout="box" />
      </Box>
    </Box>
  );
};

export default SectionTitle;
