import { Box, Button, Container, Typography } from "@mui/material";

import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import { primaryColor } from "src/application/shared/themes";
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { useTranslation } from "react-i18next";

const FinalCTASection = () => {
  const { t } = useTranslation("page");
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  return (
    <Box
      component="section"
      sx={{
        py: { xs: 8, md: 12 },
        background: `linear-gradient(135deg, ${primaryColor}15 0%, ${primaryColor}05 100%)`,
        borderTop: `1px solid ${primaryColor}20`,
        borderBottom: `1px solid ${primaryColor}20`,
      }}
    >
      <Container maxWidth="md">
        <Box
          sx={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 3,
          }}
        >
          <Box
            sx={{
              width: 80,
              height: 80,
              borderRadius: "50%",
              bgcolor: `${primaryColor}20`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <RocketLaunchIcon sx={{ fontSize: 40, color: primaryColor }} />
          </Box>

          <Typography
            variant="h3"
            component="h2"
            sx={{
              fontWeight: 700,
              fontSize: { xs: "1.75rem", md: "2.5rem" },
            }}
          >
            {t("features.finalCta.title")}
          </Typography>

          <Typography
            variant="h6"
            component="p"
            sx={{
              color: "text.secondary",
              maxWidth: 600,
              fontWeight: 400,
              lineHeight: 1.6,
            }}
          >
            {t("features.finalCta.subtitle")}
          </Typography>

          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              gap: 2,
              mt: 2,
            }}
          >
            <Button
              variant="contained"
              size="large"
              onClick={() => {
                trackEvent("cta_click", {
                  cta: "final_get_started_free",
                  source: "final_cta",
                });
                trackEvent("login", {
                  method: "modal_open",
                  source: "final_cta",
                });
                handleToggleLoginModal();
              }}
              sx={{ color: "white" }}
            >
              {t("features.getStartedFree")}
            </Button>
            <Button
              variant="outlined"
              size="large"
              onClick={() => {
                trackEvent("cta_click", {
                  cta: "final_see_how_it_works",
                  source: "final_cta",
                });
                const element = document.getElementById("how-it-works");
                element?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              {t("features.seeHowItWorks")}
            </Button>
          </Box>

          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1,
              mr: 1,
            }}
          >
            {t("features.finalCta.noCreditCard")}
            <Typography
              variant="body2"
              component="span"
              sx={{ ml: 1, color: primaryColor }}
            >
              {t("features.finalCta.freeToStart")}
            </Typography>
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default FinalCTASection;
