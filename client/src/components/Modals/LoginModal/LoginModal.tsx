import { Avatar, Box, Button, Divider, Typography } from "@mui/material";
import { Close, LockOpenOutlined } from "@mui/icons-material";

import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { LoaderVariantEnum } from "src/shared/types/types";
import PhoneOtpAuthForm from "src/components/shared/Auth/PhoneOtpAuthForm";
import SocialLogin from "./features/SocialLogin/SocialLogin";
import { useLoginModalContext } from "./store/Provider";

export const LoginModal = () => {
  const {
    store: { state, handleIsFetching, handleToggleLoginModal },
  } = useLoginModalContext();

  const onCloseModal = (
    event: {},
    reason: "backdropClick" | "escapeKeyDown"
  ) => {
    if (reason && reason === "backdropClick") return;

    handleCloseModal();
  };

  const handleCloseModal = () => {
    handleIsFetching(false);
    handleToggleLoginModal();
  };

  return (
    <>
      <Dialog
        maxWidth="sm"
        scroll="body"
        fullWidth={true}
        open={state.isVisible}
        onClose={onCloseModal}
      >
        <DialogContent sx={{ position: "relative" }}>
          {state.isFetching && (
            <LoaderSpinner variant={LoaderVariantEnum.Dots} />
          )}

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
            alignItems="center"
            justifyContent="center"
            sx={{
              width: "100%",
            }}
            className="login-form-wrapper"
          >
            <Box
              display="flex"
              flexDirection="column"
              alignItems="stretch"
              justifyContent="center"
              gap={2}
              sx={{
                marginTop: 4,
                width: "100%",
                maxWidth: "420px",
              }}
              className="social-login-wrapper"
            >
              <SocialLogin authType="login" />
              <Divider>or continue with phone</Divider>
              <PhoneOtpAuthForm
                authType="login"
                onAuthSuccess={handleCloseModal}
              />
            </Box>
          </Box>
        </DialogContent>

        <DialogActions>
          <Button
            size="small"
            type="button"
            color="primary"
            aria-label="close"
            variant="contained"
            startIcon={<Close />}
            onClick={handleCloseModal}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
