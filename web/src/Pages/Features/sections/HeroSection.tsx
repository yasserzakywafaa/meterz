import { Box, Button, Container, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { routes } from "src/application/routes";
import { trackEvent } from "src/shared/utils/ga4";
import TakeoffSheet from "./TakeoffSheet";

const HeroSection = () => {
  const { t } = useTranslation("page");
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const handleGetStarted = () => {
    trackEvent("cta_click", { cta: "hero_get_started_free", source: "hero" });
    trackEvent("login", { method: "modal_open", source: "hero_get_started" });
    handleToggleLoginModal();
  };

  return (
    <Box component="section" id="hero" sx={{ pt: { xs: 4, md: 7 }, pb: { xs: 7, md: 11 } }}>
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 7fr) minmax(0, 5fr)" },
            columnGap: 6,
            rowGap: 2.5,
            alignItems: "end",
            mb: { xs: 4, md: 5 },
          }}
        >
          <Typography variant="h1">{t("features.heroHeadline")}</Typography>
          <Box>
            <Typography sx={{ color: "text.secondary", fontSize: { xs: "1.0625rem", md: "1.125rem" }, maxWidth: "46ch" }}>
              {t("features.heroSubheadline")}
            </Typography>
            <Box sx={{ mt: 2.5, display: "flex", flexWrap: "wrap", gap: 1.5 }}>
              <Button variant="contained" size="large" onClick={handleGetStarted}>
                {t("features.getStartedFree")}
              </Button>
              <Button
                component={Link}
                to={routes.demo}
                variant="outlined"
                size="large"
                onClick={() => trackEvent("cta_click", { cta: "hero_try_demo", source: "hero" })}
              >
                {t("features.tryDemo")}
              </Button>
            </Box>
          </Box>
        </Box>
        <TakeoffSheet />
      </Container>
    </Box>
  );
};

export default HeroSection;
