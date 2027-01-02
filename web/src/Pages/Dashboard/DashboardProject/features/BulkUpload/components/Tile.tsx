import { Box, Paper, Typography } from "@mui/material";
import { AnimatedNumber } from "@yasserzakywafaa/client-core/web/motion";
import type { ReactNode } from "react";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";

/** One of the two main figures, with what has to be said about it below. */
const Tile = ({ label, value, digits = 2, unit, strong, children }: { label: string; value: number | null; digits?: number; unit: string; strong?: boolean; children?: ReactNode }) => {
  const fmt = useNumberFormat(digits);
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, borderColor: strong ? "primary.main" : "divider" }}>
      <Typography variant="body2" color="textSecondary">
        {label}
      </Typography>
      <Typography component="p" sx={{ fontSize: { xs: 36, sm: 44 }, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, fontVariantNumeric: "tabular-nums" }}>
        {value ? <AnimatedNumber value={value} format={fmt} animateOnMount /> : "–"}{" "}
        <Typography component="span" sx={{ fontSize: 19, fontWeight: 500, color: "text.secondary", letterSpacing: 0 }}>
          {unit}
        </Typography>
      </Typography>
      <Box sx={{ mt: 0.75, display: "grid", gap: 1, justifyItems: "start" }}>{children}</Box>
    </Paper>
  );
};

export default Tile;
