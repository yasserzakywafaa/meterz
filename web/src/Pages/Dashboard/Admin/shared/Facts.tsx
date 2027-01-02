import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

export interface Fact {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}

/** A few figures side by side, on one sheet with lines between them. */
const Facts = ({ facts }: { facts: Fact[] }) => (
  <Box component="dl" sx={{ m: 0, mb: 3, display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: `repeat(${facts.length}, minmax(0, 1fr))` }, gap: "1px", bgcolor: "divider", border: 1, borderColor: "divider" }}>
    {facts.map(({ label, value, note }, i) => (
      <Box key={label} sx={{ bgcolor: "background.paper", p: 2, minWidth: 0, gridColumn: { xs: facts.length % 2 && i === facts.length - 1 ? "span 2" : "auto", md: "auto" } }}>
        <Typography component="dt" variant="body2" color="textSecondary">
          {label}
        </Typography>
        <Typography component="dd" sx={{ m: 0, fontSize: 22, fontWeight: 600, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}>
          {value}
        </Typography>
        {note && (
          <Typography component="dd" variant="caption" color="textSecondary" sx={{ m: 0, display: "block" }}>
            {note}
          </Typography>
        )}
      </Box>
    ))}
  </Box>
);

export default Facts;
