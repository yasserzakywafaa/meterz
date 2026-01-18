import { Button } from "@mui/material";
import { LinkedIn as LinkedInIcon } from "@mui/icons-material";
import React from "react";

interface LinkedInAuthProps {
  authType?: "login" | "register";
  onSuccessCallbackFn?: () => void;
  disabled?: boolean;
}

const LinkedInAuth: React.FC<LinkedInAuthProps> = ({
  authType = "login",
  onSuccessCallbackFn,
  disabled = false,
}) => {
  const handleLinkedInLogin = () => {
    // Redirect to server-side OAuth2 flow
    const baseUrl =
      process.env.REACT_APP_ENV === "development"
        ? process.env.REACT_APP_DEV_SERVER_URL
        : process.env.REACT_APP_PROD_SERVER_URL;

    window.location.href = `${baseUrl}/oauth2/linkedin`;
  };

  return (
    <Button
      fullWidth
      variant="outlined"
      startIcon={<LinkedInIcon />}
      onClick={handleLinkedInLogin}
      disabled={disabled}
      sx={{
        borderColor: "#0077b5",
        color: "#0077b5",
        "&:hover": {
          borderColor: "#0077b5",
          backgroundColor: "#f8f9fa",
        },
        textTransform: "none",
        py: 1.5,
      }}
    >
      Continue with LinkedIn
    </Button>
  );
};

export default LinkedInAuth;
