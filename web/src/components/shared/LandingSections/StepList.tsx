import { Box, Typography } from "@mui/material";

/** A numbered procedure. */
const StepList = ({ steps }: { steps: string[] }) => (
  <Box
    component="ol"
    sx={{ m: 0, mb: 4, paddingInlineStart: 3, maxWidth: "68ch", "& li::marker": { fontWeight: 600, color: "text.primary" } }}
  >
    {steps.map((step) => (
      <Typography component="li" key={step} sx={{ mb: 1, paddingInlineStart: 1, color: "text.secondary" }}>
        {step}
      </Typography>
    ))}
  </Box>
);

export default StepList;
