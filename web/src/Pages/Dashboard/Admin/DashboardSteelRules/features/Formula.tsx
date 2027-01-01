import { Box, Typography } from "@mui/material";

/** A formula with its terms strong and its signs quiet, so the terms can be read at a glance. */
const Formula = ({ text }: { text: string }) => (
  <Typography component="p" sx={{ fontSize: { xs: "1.0625rem", sm: "1.25rem" }, fontWeight: 600, lineHeight: 1.5, textWrap: "balance" }}>
    {text.split(/( [×/+−] |[(),:;])/).map((part, i) =>
      i % 2 ? (
        <Box key={i} component="span" sx={{ color: "text.secondary", fontWeight: 400 }}>
          {part}
        </Box>
      ) : (
        part
      ),
    )}
  </Typography>
);

export default Formula;
