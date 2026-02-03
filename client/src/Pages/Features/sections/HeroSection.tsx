import { Box, Button, Container, Typography } from "@mui/material";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { primaryColor } from "src/application/shared/themes";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";

const HeroSection = () => {
  const {
    store: { handleToggleLoginModal },
  } = useLoginModalContext();

  const handleTryForFreeClick = () => {
    handleToggleLoginModal();
  };

  const handleSeeHowItWorksClick = () => {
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
          {/* Badge */}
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
              AI-Powered Quantity Takeoff
            </Typography>
          </Box>

          {/* Main Headline */}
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
            Generate Accurate BOQ from{" "}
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
                  borderRadius: 2,
                },
              }}
            >
              DWG Files
            </Box>{" "}
            in Minutes
          </Typography>

          {/* Subheadline */}
          <Typography
            variant="h2"
            component="p"
            color="text.secondary"
            sx={{
              fontSize: { xs: "1.1rem", sm: "1.25rem", md: "1.5rem" },
              lineHeight: 1.6,
              mb: 4,
              maxWidth: 700,
            }}
          >
            AI-powered Quantity Takeoff for construction professionals. Upload
            your drawings, get your Bill of Quantities instantly.
          </Typography>

          {/* CTA Buttons */}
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
              Try For Free
            </Button>

            <Button
              variant="outlined"
              size="large"
              color="secondary"
              onClick={handleSeeHowItWorksClick}
              startIcon={<PlayArrowIcon />}
              // sx={{ color: "black" }}
            >
              See How It Works
            </Button>
          </Box>

          {/* Trust Indicator */}
          <Typography variant="body2" color="text.secondary">
            No credit card required. Start with{" "}
            <Box component="span" sx={{ fontWeight: 600, color: primaryColor }}>
              4 free projects
            </Box>
            .
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default HeroSection;
