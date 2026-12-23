import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";

export interface Fact {
  title: string;
  description: ReactNode;
  /** Short value shown at the end of the row, such as file extensions. */
  value?: string;
}

/** Ruled rows of name, explanation and an optional value, like a specification table. */
const FactList = ({ items }: { items: Fact[] }) => (
  <Box component="dl" sx={{ m: 0, borderTop: 1, borderColor: "borderStrong" }}>
    {items.map((item) => (
      <Box
        key={item.title}
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            md: item.value ? "minmax(0, 3fr) minmax(0, 6fr) minmax(0, 3fr)" : "minmax(0, 3fr) minmax(0, 9fr)",
          },
          columnGap: 4,
          rowGap: 0.5,
          py: 2,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Typography component="dt" sx={{ fontWeight: 600 }}>
          {item.title}
        </Typography>
        <Typography component="dd" sx={{ m: 0, color: "text.secondary", maxWidth: "62ch" }}>
          {item.description}
        </Typography>
        {item.value && (
          <Typography component="dd" sx={{ m: 0, fontWeight: 600, textAlign: { md: "end" } }}>
            <bdi>{item.value}</bdi>
          </Typography>
        )}
      </Box>
    ))}
  </Box>
);

export default FactList;
