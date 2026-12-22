import { Box, Button, Container, Typography } from "@mui/material";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { Link } from "react-router-dom";
import { routes } from "src/application/routes";
import { primaryColor } from "src/application/shared/themes";
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { Trans, useTranslation } from "react-i18next";

const HeroSection = () => {
  const { t } = useTranslation("page");
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const handleTryForFreeClick = () => {
    trackEvent("cta_click", { cta: "hero_get_started_free", source: "hero" });
    trackEvent("login", { method: "modal_open", source: "hero_get_started" });
    handleToggleLoginModal();
  };

  const handleSeeHowItWorksClick = () => {
    trackEvent("cta_click", { cta: "hero_see_how_it_works", source: "hero" });
    const element = document.getElementById("how-it-works");
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <Box
      component="section"
      id="hero"
      sx={{
        pt: { xs: 6, sm: 10 },
        pb: { xs: 4, sm: 8 },
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            maxWidth: 900,
            mx: "auto",
          }}
        >
          <Box
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 1,
              px: 2,
              py: 0.75,
              mb: 3,
              borderRadius: 50,
              bgcolor: `${primaryColor}15`,
              border: "1px solid",
              borderColor: `${primaryColor}30`,
            }}
          >
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                bgcolor: primaryColor,
                animation: "pulse 2s infinite",
                "@keyframes pulse": {
                  "0%": { opacity: 1 },
                  "50%": { opacity: 0.5 },
                  "100%": { opacity: 1 },
                },
              }}
            />
            <Typography
              variant="caption"
              sx={{ fontWeight: 600, color: primaryColor }}
            >
              {t("features.badge")}
            </Typography>
          </Box>

          <Typography
            variant="h1"
            component="h1"
            sx={{
              fontWeight: 800,
              fontSize: { xs: "2rem", sm: "2.75rem", md: "3.5rem" },
              lineHeight: 1.2,
              mb: 3,
            }}
          >
            <Trans
              i18nKey="features.heroHeadline"
              ns="page"
              components={{
                highlight: (
                  <Box
                    component="span"
                    sx={{
                      color: primaryColor,
                      position: "relative",
                      "&::after": {
                        content: '""',
                        position: "absolute",
                        bottom: 4,
                        left: 0,
                        right: 0,
                        height: 4,
                        bgcolor: `${primaryColor}30`,
                      },
                    }}
                  />
                ),
              }}
            />
          </Typography>

          <Typography
            variant="h2"
            component="p"
            sx={{
              color: "text.secondary",
              fontSize: { xs: "1.1rem", sm: "1.25rem", md: "1.5rem" },
              lineHeight: 1.6,
              mb: 4,
              maxWidth: 700,
            }}
          >
            {t("features.heroSubheadline")}
          </Typography>

          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              gap: 2,
              mb: 3,
              width: { xs: "100%", sm: "auto" },
            }}
          >
            <Button
              variant="contained"
              size="large"
              onClick={handleTryForFreeClick}
              startIcon={<ArrowForwardIcon />}
              sx={{ color: "white" }}
            >
              {t("features.getStartedFree")}
            </Button>

            <Button
              component={Link}
              to={routes.demo}
              variant="outlined"
              size="large"
              onClick={() => trackEvent("cta_click", { cta: "hero_try_demo", source: "hero" })}
              startIcon={<UploadFileIcon />}
            >
              {t("features.tryDemo")}
            </Button>

            <Button
              variant="text"
              size="large"
              color="secondary"
              onClick={handleSeeHowItWorksClick}
              startIcon={<PlayArrowIcon />}
            >
              {t("features.seeHowItWorks")}
            </Button>
          </Box>

          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            <Trans
              i18nKey="features.heroTrustNote"
              ns="page"
              components={{
                joinCode: (
                  <Box
                    component="span"
                    sx={{ fontWeight: 600, color: primaryColor }}
                  />
                ),
              }}
            />
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default HeroSection;
