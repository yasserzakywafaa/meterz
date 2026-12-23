import { Button } from "@mui/material";

import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import AuthPanel from "src/components/shared/Auth/AuthPanel";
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
        maxWidth="xs"
        scroll="body"
        fullWidth={true}
        open={state.isVisible}
        onClose={onCloseModal}
      >
        <DialogContent sx={{ position: "relative" }}>
          {state.isFetching && (
            <LoaderSpinner variant={LoaderVariantEnum.Dots} />
          )}

          <AuthPanel title={t("modalLoginHeading")}>
            <SocialLogin authType="login" />
            <PhoneAuth authType="login" onAuthSuccess={handleCloseModal} />
          </AuthPanel>
        </DialogContent>

        <DialogActions>
          <Button
            size="small"
            type="button"
            color="inherit"
            aria-label="close"
            variant="text"
            onClick={handleCloseModal}
          >
            {tCommon("close")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
