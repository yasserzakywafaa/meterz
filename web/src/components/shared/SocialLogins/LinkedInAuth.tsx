import { Button } from "@mui/material";
import END_POINTS from "src/application/shared/endpoints";
import { LinkedIn as LinkedInIcon } from "@mui/icons-material";
import React from "react";
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { useRegisterModalContext } from "src/components/Modals/RegisterModal/store/Provider";
import { useTranslation } from "react-i18next";

interface LinkedInAuthProps {
  authType?: "login" | "register";
  disabled?: boolean;
}

const LinkedInAuth: React.FC<LinkedInAuthProps> = ({
  authType = "login",
  disabled = false,
}) => {
  const { t } = useTranslation("auth");
  const isRegister = authType === "register";
  const { store: loginStore } = useLoginModalContext();
  const { store: registerStore } = useRegisterModalContext();

  const handleLinkedInLogin = () => {
    trackEvent(isRegister ? "sign_up" : "login", {
      method: "linkedin",
      source: "social_auth_button",
    });
    if (isRegister) {
      registerStore.handleIsFetching(true);
    } else {
      loginStore.handleIsFetching(true);
    }
    window.location.assign(END_POINTS.AUTH.LINKEDIN);
  };

  return (
    <Button
      fullWidth
      variant="contained"
      onClick={handleLinkedInLogin}
      disabled={disabled}
      sx={{
        display: "flex",
        justifyContent: "center", py: 1.25,
        textTransform: "none",
        gap: 2,
      }}
    >
      <LinkedInIcon />
      {isRegister ? t("registerWithLinkedIn") : t("loginWithLinkedIn")}
    </Button>
  );
};

export default LinkedInAuth;
