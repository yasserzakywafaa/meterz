import { Box, Button, Typography } from "@mui/material";
import { Close, LockOutlined } from "@mui/icons-material";

import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { LoaderVariantEnum } from "src/shared/types/types";
import PhoneAuth from "src/components/shared/SocialLogins/PhoneAuth";
import SocialRegister from "./features/SocialRegister/SocialRegister";
import { useRegisterModalContext } from "./store/Provider";
import { useTranslation } from "react-i18next";

export const RegisterModal = () => {
  const { t } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const {
    store: { state, handleIsFetching, handleToggleRegisterModal },
  } = useRegisterModalContext();

  const onCloseModal = (
    event: {},
    reason: "backdropClick" | "escapeKeyDown",
  ) => {
    if (reason && reason === "backdropClick") return;

    handleCloseModal();
  };

  const handleCloseModal = () => {
    handleIsFetching(false);
    handleToggleRegisterModal();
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
            <LockOutlined color="primary" sx={{ m: 1 }} />
            <Typography component="h1" variant="h5">
              {t("modalRegisterHeading")}
            </Typography>
          </Box>
          <Box
            className="register-form-wrapper"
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
              <SocialRegister authType="register" />
              <PhoneAuth authType="register" onAuthSuccess={handleCloseModal} />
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
