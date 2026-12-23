import { Box, Button, Container, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { trackEvent } from "src/shared/utils/ga4";

const FinalCTASection = () => {
  const { t } = useTranslation("page");
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  return (
    <Box component="section" sx={{ bgcolor: "#13376F", color: "#fff", py: { xs: 7, md: 9 } }}>
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", md: "flex-end" },
            gap: 4,
          }}
        >
          <Box>
            <Typography variant="h2" sx={{ maxWidth: "20ch" }}>
              {t("features.finalCta.title")}
            </Typography>
            <Typography sx={{ mt: 1.5, maxWidth: "56ch", color: "#D5E1F5", fontSize: "1.0625rem" }}>
              {t("features.finalCta.subtitle")}
            </Typography>
          </Box>
          <Button
            variant="contained"
            size="large"
            onClick={() => {
              trackEvent("cta_click", { cta: "final_get_started_free", source: "final_cta" });
              trackEvent("login", { method: "modal_open", source: "final_cta" });
              handleToggleLoginModal();
            }}
            sx={{ flexShrink: 0, bgcolor: "#fff", color: "#13376F", "&:hover": { bgcolor: "#E6EDF9" } }}
          >
            {t("features.getStartedFree")}
          </Button>
        </Box>
      </Container>
    </Box>
  );
};

export default FinalCTASection;
