import { Box, Button, Container, Typography } from "@mui/material";

import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import { primaryColor } from "src/application/shared/themes";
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
            Ready to Transform Your Quantity Takeoff?
          </Typography>

          {/* Subheadline */}
          <Typography
            variant="h6"
            color="text.secondary"
            sx={{
              maxWidth: 600,
              fontWeight: 400,
              lineHeight: 1.6,
            }}
          >
            Join hundreds of construction professionals who save hours on every
            project with Metriz's AI-powered BOQ generation.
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
              onClick={handleToggleLoginModal}
              sx={{ color: "white" }}
            >
              Start For Free
            </Button>
            <Button
              variant="outlined"
              size="large"
              onClick={() => {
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
            color="text.secondary"
            sx={{ mt: 1, mr: 1 }}
          >
            No credit card required
            <Typography
              variant="body2"
              component="span"
              sx={{ ml: 1, color: primaryColor }}
            >
              4 free projects included
            </Typography>
          </Typography>
        </Box>
      </Container>
    </Box>
  );
};

export default FinalCTASection;
