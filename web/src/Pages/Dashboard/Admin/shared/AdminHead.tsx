import { Box, Chip, Typography } from "@mui/material";
import type { ReactNode } from "react";

interface AdminHeadProps {
  title: string;
  subtitle?: string;
  /** the list shows only a part: what, and how to see all again */
  narrowed?: { label: string; onClear: () => void };
  children?: ReactNode;
}

const AdminHead = ({ title, subtitle, narrowed, children }: AdminHeadProps) => (
  <Box sx={{ mb: 3 }}>
    <Typography variant="h4" component="h1">
      {title}
    </Typography>
    {subtitle && (
      <Typography color="textSecondary" sx={{ mt: 0.5, maxWidth: "75ch" }}>
        {subtitle}
      </Typography>
    )}
    {narrowed && <Chip variant="outlined" label={<bdi>{narrowed.label}</bdi>} onDelete={narrowed.onClear} sx={{ mt: 1.5 }} data-narrowed />}
    {children}
  </Box>
);

export default AdminHead;
