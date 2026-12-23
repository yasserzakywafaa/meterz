import { Box, ButtonBase, Container } from "@mui/material";
import { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAppDirection } from "@yasserzakywafaa/client-core/web/i18n";

import { SCENES, SceneName } from "./scenes";
import { useScene } from "./useScene";

export interface SceneProps {
  name: SceneName;
  /** Translated words the scene writes, in the order it expects. */
  labels?: string[];
  /**
   * `behind`: a layer behind the text from `md` up, with the figure on the empty side; its own band
   * below the text on small screens (the parent is a flex column). `box`: fills a box of its own.
   */
  layout?: "behind" | "box";
}

/** One animated scene on the hairline grid, with its pause button. Decorative: the text carries the message. */
export const Scene = ({ name, labels = [], layout = "behind" }: SceneProps) => {
  const { t } = useTranslation("common");
  const rtl = useAppDirection() === "rtl";
  const behind = layout === "behind";
  const { ref, paused, toggle } = useScene(SCENES[name], { labels, rtl, beside: behind });
  const label = t(paused ? "motion.play" : "motion.pause");

  return (
    <Box
      sx={
        behind
          ? {
              position: { xs: "relative", md: "absolute" },
              inset: { md: 0 },
              height: { xs: 260, sm: 300, md: "auto" },
              order: { xs: 2, md: 0 },
              mt: { xs: 3, md: 0 },
            }
          : { position: "relative", width: "100%", height: "100%" }
      }
    >
      <Box
        component="canvas"
        ref={ref}
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          opacity: 0,
          transition: "opacity 600ms ease-out",
        }}
      />
      <Container
        maxWidth="lg"
        disableGutters={!behind}
        sx={{ position: "absolute", insetInline: 0, bottom: 0, height: 0, pointerEvents: "none", zIndex: 2 }}
      >
        <ButtonBase
          onClick={toggle}
          aria-label={label}
          title={label}
          sx={{
            position: "absolute",
            bottom: 12,
            insetInlineEnd: behind ? { xs: 16, sm: 24 } : 12,
            width: 28,
            height: 28,
            border: 1,
            borderColor: "borderStrong",
            bgcolor: "background.default",
            color: "text.secondary",
            pointerEvents: "auto",
            "&:hover": { color: "text.primary", borderColor: "text.primary" },
            // Reduced motion already shows a still frame.
            "@media (prefers-reduced-motion: reduce)": { display: "none" },
          }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden focusable="false">
            <path d={paused ? "M2 1L9 5L2 9Z" : "M1.5 1H4V9H1.5ZM6 1H8.5V9H6Z"} fill="currentColor" />
          </svg>
        </ButtonBase>
      </Container>
    </Box>
  );
};

/** A page or section head: text on the start side, its scene on the other. */
export const SceneHead = ({
  scene,
  labels,
  children,
  minHeight = 380,
  component = "section",
  id,
  background,
}: {
  scene: SceneName;
  labels?: string[];
  children: ReactNode;
  minHeight?: number;
  component?: "section" | "header" | "div";
  id?: string;
  background?: "paper";
}) => (
  <Box
    component={component}
    id={id}
    sx={{
      position: "relative",
      display: "flex",
      flexDirection: "column",
      justifyContent: { md: "center" },
      minHeight: { md: minHeight },
      overflow: "hidden",
      ...(background === "paper" && { bgcolor: "background.paper", borderBlock: 1, borderColor: "divider" }),
    }}
  >
    <Scene name={scene} labels={labels} />
    <Container maxWidth="lg" sx={{ position: "relative", zIndex: 1, pt: { xs: 5, md: 7 }, pb: { xs: 0, md: 7 } }}>
      <Box sx={{ maxWidth: { md: "50%" }, "& p": { textWrap: "pretty" } }}>{children}</Box>
    </Container>
  </Box>
);
