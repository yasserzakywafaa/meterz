import { Box, Button, Container, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { routes } from "src/application/routes";
import { trackEvent } from "src/shared/utils/ga4";
import { SceneHead } from "src/components/shared/Scene";
import TakeoffSheet from "src/components/shared/TakeoffSample/TakeoffSheet";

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
    <Box id="hero">
      <SceneHead scene="takeoff" minHeight={520}>
        <Typography variant="h1">{t("features.heroHeadline")}</Typography>
        <Typography sx={{ mt: 2.5, color: "text.secondary", fontSize: { xs: "1.0625rem", md: "1.125rem" }, maxWidth: "46ch" }}>
          {t("features.heroSubheadline")}
        </Typography>
        <Box sx={{ mt: 3, display: "flex", flexWrap: "wrap", gap: 1.5 }}>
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
      </SceneHead>
      <Container maxWidth="lg" sx={{ pt: { xs: 3, md: 0 }, pb: { xs: 7, md: 11 } }}>
        <TakeoffSheet />
      </Container>
    </Box>
  );
};

export default HeroSection;
