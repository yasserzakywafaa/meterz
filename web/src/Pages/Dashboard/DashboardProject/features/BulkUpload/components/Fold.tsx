import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

interface FoldProps {
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** A part of the quantities page that stays closed until somebody wants it. */
const Fold = ({ title, hint, open, onToggle, children }: FoldProps) => {
  const { t } = useTranslation("dashboard");
  const id = useId();
  return (
    <Paper variant="outlined" sx={{ mb: 2 }}>
      <Typography component="h3" sx={{ m: 0 }}>
        <ButtonBase
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={id}
          sx={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, px: { xs: 2, sm: 3 }, py: 2, textAlign: "start", font: "inherit", "&:hover": { bgcolor: "action.hover" } }}
        >
          <Box component="span" sx={{ minWidth: 0 }}>
            <Box component="span" sx={{ display: "block", typography: "h6", fontWeight: 600 }}>
              {title}
            </Box>
            {hint && (
              <Typography component="span" variant="body2" color="textSecondary">
                {hint}
              </Typography>
            )}
          </Box>
          <Box component="span" sx={{ display: "flex", alignItems: "center", flexShrink: 0, color: "primary.main", fontSize: 14, fontWeight: 600 }}>
            {t(open ? "bulkUpload.quantities.close" : "bulkUpload.quantities.open")}
            {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </Box>
        </ButtonBase>
      </Typography>
      <Box id={id} sx={{ px: { xs: 1.5, sm: 3 }, pb: open ? { xs: 2, sm: 3 } : 0 }}>
        {open && children}
      </Box>
    </Paper>
  );
};

export default Fold;
