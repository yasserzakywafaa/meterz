import { Box, Container, ContainerProps } from "@mui/material";
import { ReactNode } from "react";

export type SectionBackground = "default" | "alternate" | "primary";

interface SectionWrapperProps {
  id?: string;
  children: ReactNode;
  background?: SectionBackground;
  maxWidth?: ContainerProps["maxWidth"];
  spacing?: "compact" | "normal" | "wide";
  disableContainer?: boolean;
}

const getBackgroundStyles = (background: SectionBackground) => {
  switch (background) {
    case "alternate":
      return {
        bgcolor: "action.hover",
      };
    case "primary":
      return {
        bgcolor: "primary.main",
        color: "primary.contrastText",
      };
    default:
      return {
        bgcolor: "transparent",
      };
  }
};

const getSpacingStyles = (spacing: "compact" | "normal" | "wide") => {
  switch (spacing) {
    case "compact":
      return { py: { xs: 4, sm: 6 } };
    case "wide":
      return { py: { xs: 8, sm: 12 } };
    default:
      return { py: { xs: 6, sm: 8 } };
  }
};

const SectionWrapper = ({
  id,
  children,
  background = "default",
  maxWidth = "lg",
  spacing = "normal",
  disableContainer = false,
}: SectionWrapperProps) => {
  const backgroundStyles = getBackgroundStyles(background);
  const spacingStyles = getSpacingStyles(spacing);

  return (
    <Box
      component="section"
      id={id}
      sx={{
        ...backgroundStyles,
        ...spacingStyles,
        width: "100%",
      }}
    >
      {disableContainer ? (
        children
      ) : (
        <Container maxWidth={maxWidth}>{children}</Container>
      )}
    </Box>
  );
};

export default SectionWrapper;
