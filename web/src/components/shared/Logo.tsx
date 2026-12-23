import { Box } from "@mui/material";
import { Link } from "react-router-dom";

import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";

export interface LogoProps {
  /** Height of the mark in px. */
  size?: number;
  /** Mark and name (default), or the mark alone. */
  variant?: "full" | "mark";
  /** Link to the home page (default true). */
  link?: boolean;
  onClick?: () => void;
}

/** The three bars, drawn in the current scheme's drafting blue. */
const Mark = ({ size }: { size: number }) => (
  <Box
    component="svg"
    viewBox="22 162 1047 756"
    aria-hidden
    sx={{ height: size, width: (size * 1047) / 756, display: "block", fill: "var(--mui-palette-primary-main)" }}
  >
    <path d="M371 162l124 270-226 486H22zM659 162l121 270-225 486H310zM945 162l124 270-225 486H598z" />
  </Box>
);

const Logo = ({ size = 22, variant = "full", link = true, onClick }: LogoProps) => {
  const localizedPath = useLocalizedPath();
  const content = (
    <>
      <Mark size={size} />
      {variant === "full" && <span>Meterz</span>}
    </>
  );
  const sx = {
    display: "inline-flex",
    alignItems: "center",
    gap: 1.25,
    color: "text.primary",
    textDecoration: "none",
    fontSize: size,
    fontWeight: 700,
    fontStretch: "112%",
    letterSpacing: "-0.02em",
    lineHeight: 1,
    borderRadius: 1,
  } as const;

  return link ? (
    <Box component={Link} to={localizedPath(routes.features)} aria-label="Meterz" onClick={onClick} sx={sx}>
      {content}
    </Box>
  ) : (
    <Box role="img" aria-label="Meterz" sx={sx}>
      {content}
    </Box>
  );
};

export default Logo;
