import { Box, Container, ContainerProps } from "@mui/material";
import { ReactNode } from "react";

interface SectionWrapperProps {
  id?: string;
  children: ReactNode;
  /** `paper`: a white band between two thin rules. */
  background?: "default" | "paper";
  maxWidth?: ContainerProps["maxWidth"];
  spacing?: "compact" | "normal";
}

const SectionWrapper = ({
  id,
  children,
  background = "default",
  maxWidth = "lg",
  spacing = "normal",
}: SectionWrapperProps) => (
  <Box
    component="section"
    id={id}
    sx={{
      py: spacing === "compact" ? { xs: 5, md: 7 } : { xs: 7, md: 11 },
      ...(background === "paper" && {
        bgcolor: "background.paper",
        borderBlock: 1,
        borderColor: "divider",
      }),
    }}
  >
    <Container maxWidth={maxWidth}>{children}</Container>
  </Box>
);

export default SectionWrapper;
