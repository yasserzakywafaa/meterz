import { Fab, Zoom } from "@mui/material";
import { useEffect, useState } from "react";

import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import { scrollToTop, useDetectScroll } from "@yasserzakywafaa/client-core/web";

const ScrollToTopButton = () => {
  const [isVisible, setIsVisible] = useState(false);
  const { isScrolledFromTop } = useDetectScroll();

  const toggleVisibility = () => {
    setIsVisible(isScrolledFromTop);
  };

  useEffect(() => {
    toggleVisibility();
  }, [isScrolledFromTop]);

  return (
    <Zoom in={isVisible}>
      <Fab
        size="small"
        color="primary"
        onClick={scrollToTop}
        aria-label="scroll back to top"
        sx={{
          position: "fixed",
          bottom: (theme) => theme.spacing(3),
          right: (theme) => theme.spacing(3),
          boxShadow: "0 4px 12px -4px rgba(9, 20, 32, 0.4)",
        }}
      >
        <KeyboardArrowUpIcon />
      </Fab>
    </Zoom>
  );
};

export default ScrollToTopButton;
