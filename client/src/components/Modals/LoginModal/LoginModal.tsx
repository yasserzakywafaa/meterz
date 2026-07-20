import { Box, Button, Typography } from "@mui/material";
import { Close, LockOpenOutlined } from "@mui/icons-material";

import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { LoaderVariantEnum } from "src/shared/types/types";
import PhoneAuth from "src/components/shared/SocialLogins/PhoneAuth";
import SocialLogin from "./features/SocialLogin/SocialLogin";
import { useLoginModalContext } from "./store/Provider";
import { useTranslation } from "react-i18next";

export const LoginModal = () => {
  const { t } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const {
    store: { state, handleIsFetching, handleToggleLoginModal },
  } = useLoginModalContext();

  const onCloseModal = (
    event: {},
    reason: "backdropClick" | "escapeKeyDown",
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
            <LockOpenOutlined color="primary" sx={{ m: 1 }} />

            <Typography component="h1" variant="h5">
              {t("modalLoginHeading")}
            </Typography>
          </Box>

          <Box
            className="login-form-wrapper"
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: "100%"
            }}>
            <Box
              className="social-login-wrapper"
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                justifyContent: "center",
                gap: 2,
                mt: 4
              }}>
              <SocialLogin authType="login" />
              <PhoneAuth authType="login" onAuthSuccess={handleCloseModal} />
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
            {tCommon("close")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
