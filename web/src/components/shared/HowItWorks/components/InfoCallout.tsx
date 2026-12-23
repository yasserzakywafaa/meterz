import { Alert, AlertColor, Typography } from "@mui/material";
import { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type CalloutVariant = "pro-tip" | "warning" | "note";

const severity: Record<CalloutVariant, AlertColor> = { "pro-tip": "success", warning: "warning", note: "info" };

const InfoCallout = ({ variant, children }: { variant: CalloutVariant; children: ReactNode }) => {
  const { t } = useTranslation("page");
  return (
    <Alert severity={severity[variant]} sx={{ my: 2, maxWidth: 860 }}>
      <Typography variant="body2">
        <strong>{t(`howItWorks.callouts.${variant}`)}</strong> {children}
      </Typography>
    </Alert>
  );
};

export default InfoCallout;
