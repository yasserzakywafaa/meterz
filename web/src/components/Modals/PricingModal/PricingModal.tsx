import { Button } from "@mui/material";
import { Close } from "@mui/icons-material";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { Pricing } from "src/components/shared/Pricing/Pricing";
import { usePaymentContext } from "src/components/shared/Payment/store/Provider";
import { trackEvent } from "src/shared/utils/ga4";
import { usePricingModalContext } from "./store/Provider";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

export const PricingModal = () => {
  const { t } = useTranslation("common");
  const {
    store: { state, handleTogglePricingModal },
  } = usePricingModalContext();

  const {
    store: {
      state: { prices },
    },
  } = usePaymentContext();

  useEffect(() => {
    if (!state.isVisible) return;
    trackEvent("pricing_modal_open", { source: "pricing_modal" });
  }, [state.isVisible]);

  const onCloseModal = (
    event: {},
    reason: "backdropClick" | "escapeKeyDown"
  ) => {
    if (reason && reason === "backdropClick") return;

    handleCloseModal();
  };

  const handleCloseModal = () => {
    handleTogglePricingModal();
  };

  return (
    <>
      <Dialog
        maxWidth="md"
        scroll="paper"
        fullWidth={true}
        open={state.isVisible}
        onClose={onCloseModal}
      >
        <DialogContent>
          {state.isVisible && !prices.length && (
            <LoaderSpinner position="absolute" />
          )}
          {state.isVisible && <Pricing />}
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
            {t("close")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
