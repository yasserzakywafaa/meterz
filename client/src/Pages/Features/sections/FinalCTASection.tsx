import { Box, Button, Container, Typography } from "@mui/material";

import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import { primaryColor } from "src/application/shared/themes";
import { trackEvent } from "src/shared/utils/ga4";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";

const FinalCTASection = () => {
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
          {/* Icon */}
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

          {/* Headline */}
          <Typography
            variant="h3"
            component="h2"
            sx={{
              fontWeight: 700,
              fontSize: { xs: "1.75rem", md: "2.5rem" },
            }}
          >
            Ready to Streamline Your Tendering?
          </Typography>

          {/* Subheadline */}
          <Typography
            variant="h6"
            sx={{
              color: "text.secondary",
              maxWidth: 600,
              fontWeight: 400,
              lineHeight: 1.6
            }}>
            Create a workspace, invite your team, and let AI handle the heavy
            lifting — from quantity extraction to tender-ready BOQs.
          </Typography>

          {/* CTA Buttons */}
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
              Get Started Free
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
              See How It Works
            </Button>
          </Box>

          {/* Trust indicator */}
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1,
              mr: 1
            }}>
            No credit card required.
            <Typography
              variant="body2"
              component="span"
              sx={{ ml: 1, color: primaryColor }}
            >
              Free to start, invite your whole team
            </Typography>
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default FinalCTASection;
