import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";

/** The sign-in choices under one heading, on the login and register pages and in their modals. */
const AuthPanel = ({ title, framed = false, children }: { title: string; framed?: boolean; children: ReactNode }) => (
  <Box
    sx={{
      mx: "auto",
      width: "100%",
      maxWidth: 420,
      ...(framed && {
        p: { xs: 3, sm: 4 },
        mt: { md: 4 },
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        bgcolor: "background.paper",
      }),
    }}
  >
    <Typography component="h1" variant="h4" sx={{ mb: 3 }}>
      {title}
    </Typography>
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>{children}</Box>
  </Box>
);

export default AuthPanel;
