import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Typography,
} from "@mui/material";
import React, { useState } from "react";

import { Phone } from "@mui/icons-material";
import PhoneOtpAuthForm from "src/components/shared/Auth/PhoneOtpAuthForm";
import { primaryColor } from "src/application/shared/themes";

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
  const [expanded, setExpanded] = useState(false);
  const [isWaitingForOtp, setIsWaitingForOtp] = useState(false);
  const isRegister = authType === "register";
  const label = isRegister
    ? "Register by Phone Number"
    : "Login by Phone Number";

  const handleAccordionChange = (
    _: React.SyntheticEvent,
    isExpanded: boolean,
  ) => {
    if (expanded && isWaitingForOtp && !isExpanded) return;
    setExpanded(isExpanded);
  };

  return (
    <Accordion
      expanded={expanded}
      onChange={handleAccordionChange}
      disabled={disabled}
      disableGutters
      elevation={0}
      sx={{
        border: "1px solid",
        borderColor: "divider",
        "&:before": { display: "none" },
        "&.Mui-expanded": {
          borderColor: primaryColor,
        },
      }}
    >
      <AccordionSummary
        sx={{
          p: 1.5,
          backgroundColor: "primary.main",
          color: "primary.contrastText",
          "& .MuiAccordionSummary-content": {
            m: 0,
            alignItems: "center",
            gap: 1,
          },
        }}
      >
        <Phone sx={{ fontSize: 20 }} />
        <Typography
          variant="body1"
          sx={{
            textTransform: "none",
            color: "inherit",
            fontSize: "0.875rem",
          }}
        >
          {label}
        </Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ p: 2 }}>
        <PhoneOtpAuthForm
          authType={authType}
          onAuthSuccess={onAuthSuccess}
          onWaitingForOtp={setIsWaitingForOtp}
        />
      </AccordionDetails>
    </Accordion>
  );
};

export default PhoneAuth;
