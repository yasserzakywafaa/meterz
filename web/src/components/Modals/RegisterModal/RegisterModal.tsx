import { Button } from "@mui/material";

import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import AuthPanel from "src/components/shared/Auth/AuthPanel";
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
          <AuthPanel title={t("modalRegisterHeading")}>
            <SocialRegister authType="register" />
            <PhoneAuth authType="register" onAuthSuccess={handleCloseModal} />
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
