import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  CircularProgress,
} from "@mui/material";
import React, { lazy, Suspense, useState } from "react";

import { Phone } from "@mui/icons-material";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

// The phone form pulls in mui-tel-input and libphonenumber-js (~470 KB of source):
// load it only when someone opens "by phone", not with every page.
// If the chunk can't load (offline, or a tab left open across a deploy), show a refresh
// button in place of the form instead of letting the error unmount the whole app.
const PhoneOtpAuthForm = lazy(() =>
  import("src/components/shared/Auth/PhoneOtpAuthForm").catch(() => ({
    default: PhoneFormUnavailable,
  })),
);

function PhoneFormUnavailable() {
  const { t } = useTranslation("common");
  return (
    <Button fullWidth variant="outlined" onClick={() => window.location.reload()}>
      {t("settings.refreshApp")}
    </Button>
  );
}

interface PhoneAuthProps {
  authType?: "login" | "register";
  onAuthSuccess?: () => void;
  disabled?: boolean;
}

const PhoneAuth: React.FC<PhoneAuthProps> = ({
  authType = "login",
  onAuthSuccess,
  disabled = false,
}) => {
  const { t } = useTranslation("auth");
  const [expanded, setExpanded] = useState(false);
  // Load the form on first open, then keep it mounted so typed values survive closing.
  const [formLoaded, setFormLoaded] = useState(false);
  const [isWaitingForOtp, setIsWaitingForOtp] = useState(false);
  const isRegister = authType === "register";
  const label = isRegister ? t("registerByPhone") : t("loginByPhone");

  const handleAccordionChange = (
    _: React.SyntheticEvent,
    isExpanded: boolean,
  ) => {
    if (expanded && isWaitingForOtp && !isExpanded) return;
    setExpanded(isExpanded);
    if (isExpanded) setFormLoaded(true);
  };

  const handlePhoneAuthClick = () => {
    setExpanded(!expanded);
    setFormLoaded(true);
  };

  return (
    <>
      <Button
        fullWidth
        variant="outlined"
        onClick={handlePhoneAuthClick}
        disabled={disabled}
        sx={{
          display: "flex",
          justifyContent: "center", py: 1.25,
          textTransform: "none",
          gap: 2,
        }}
      >
        <Phone />
        {label}
      </Button>

      <Accordion
        expanded={expanded}
        onChange={handleAccordionChange}
        disabled={disabled}
        disableGutters
        elevation={0}
        sx={{
          "&.MuiPaper-root": {
            marginTop: "-1.1rem",
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
          },
          border: expanded ? "1px solid" : "none",
          borderColor: expanded ? "divider" : "transparent",
          "&:before": { display: "none" },
          "&.Mui-expanded": {
            borderColor: expanded ? primaryColor : "transparent",
          },
        }}
      >
        <AccordionSummary sx={{ display: "none", border: "none" }} />
        <AccordionDetails sx={{ p: 2 }}>
          {formLoaded && (
            <Suspense fallback={<CircularProgress size={24} sx={{ display: "block", mx: "auto" }} />}>
              <PhoneOtpAuthForm
                authType={authType}
                onAuthSuccess={onAuthSuccess}
                onWaitingForOtp={setIsWaitingForOtp}
              />
            </Suspense>
          )}
        </AccordionDetails>
      </Accordion>
    </>
  );
};

export default PhoneAuth;
