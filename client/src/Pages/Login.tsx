import { Avatar, Box, Container, Divider, Typography } from "@mui/material";

import APP_CONSTANTS from "src/application/shared/app_constants";
import GoogleAuth from "src/components/shared/SocialLogins/GoogleAuth";
import LinkedInAuth from "src/components/shared/SocialLogins/LinkedInAuth";
import { LockOpenOutlined } from "@mui/icons-material";
import Page from "src/components/shared/Page/Page";
import PhoneOtpAuthForm from "src/components/shared/Auth/PhoneOtpAuthForm";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const LoginPage = () => {
  const navigate = useNavigate();
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  useEffect(() => {
    // Check BOTH localStorage AND context to be safe
    const isAuthenticated = localStorage.getItem(
      APP_CONSTANTS.LOCAL_STORAGE.AUTHENTICATED,
    );
    const hasUserInStorage = localStorage.getItem(
      APP_CONSTANTS.LOCAL_STORAGE.USER,
    );

    // Only redirect if BOTH localStorage says authenticated AND user exists in context
    if (
      isAuthenticated === "true" &&
      hasUserInStorage !== "null" &&
      auth?.user?._id
    ) {
      navigate(routes.dashboard.user.profile, { replace: true });
    }
  }, [auth, navigate]);

  // Check localStorage before rendering to prevent flash
  const isAuthenticated = localStorage.getItem(
    APP_CONSTANTS.LOCAL_STORAGE.AUTHENTICATED,
  );
  const hasUserInStorage = localStorage.getItem(
    APP_CONSTANTS.LOCAL_STORAGE.USER,
  );

  if (
    isAuthenticated === "true" &&
    hasUserInStorage !== "null" &&
    auth?.user?._id
  ) {
    return null;
  }

  return (
    <Page title="Login | Metriz">
      <Container
        sx={{
          display: "flex",
          flexDirection: " column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "50vh",
          gap: { xs: 4, sm: 8 },
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <Avatar
            sx={{
              m: 1,
              bgcolor: "transparent",
              border: " 1px solid #000",
              borderColor: "primary.main",
            }}
          >
            <LockOpenOutlined color="primary" />
          </Avatar>
          <Typography component="h1" variant="h5">
            Login to your account
          </Typography>
        </Box>

        <Box
          display="flex"
          flexDirection="column"
          gap={2}
          sx={{ width: "100%", maxWidth: "420px" }}
        >
          <GoogleAuth authType="login" />
          <LinkedInAuth authType="login" />
          <Divider>or continue with phone</Divider>
          <PhoneOtpAuthForm authType="login" />
        </Box>
      </Container>
    </Page>
  );
};

export default LoginPage;
