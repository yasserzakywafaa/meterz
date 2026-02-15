import { Avatar, Box, Container, Divider, Typography } from "@mui/material";

import GoogleAuth from "src/components/shared/SocialLogins/GoogleAuth";
import LinkedInAuth from "src/components/shared/SocialLogins/LinkedInAuth";
import { LockOpenOutlined } from "@mui/icons-material";
// import MyProfilePage from "./MyProfile/MyProfile";
import Page from "src/components/shared/Page/Page";
import PhoneOtpAuthForm from "src/components/shared/Auth/PhoneOtpAuthForm";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const RegisterPage = () => {
  const navigate = useNavigate();
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  useEffect(() => {
    if (auth?.user?._id) {
      navigate(routes.dashboard.user.profile, { replace: true });
    }
  }, [auth, navigate]);

  if (auth?.user?._id) {
    return null;
  }

  return (
    <Page title="Register | Metriz">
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
            Create a new account
          </Typography>
        </Box>

        <Box
          display="flex"
          flexDirection="column"
          gap={2}
          sx={{ width: "100%", maxWidth: "420px" }}
        >
          <GoogleAuth authType="register" />
          <LinkedInAuth authType="register" />
          <Divider>or continue with phone</Divider>
          <PhoneOtpAuthForm authType="register" />
        </Box>
      </Container>
    </Page>
  );
};

export default RegisterPage;
