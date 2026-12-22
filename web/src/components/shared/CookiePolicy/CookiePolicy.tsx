import { Box, Button, Link as MuiLink, Paper, Snackbar, Typography } from "@mui/material";

import { Trans, useTranslation } from "react-i18next";

import APP_CONSTANTS from "src/application/shared/app_constants";
import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { setGa4Consent, type Ga4ConsentChoice } from "@yasserzakywafaa/client-core/web/analytics";
import { Link as RouterLink } from "react-router-dom";
import { useState } from "react";
import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

const CONSENT_KEY = APP_CONSTANTS.LOCAL_STORAGE.COOKIE_CONSENT;

const CookiePolicy = () => {
  const { t } = useTranslation("common");
  const localizedPath = useLocalizedPath();
  // Shown after hydration: the prerendered HTML can't know the visitor's choice.
  const hydrated = useHydrated();
  const [answered, setAnswered] = useState(false);
  const visible = hydrated && !answered && !localStorage.getItem(CONSENT_KEY);

  // Google Consent Mode v2 (client-core): stores the choice and updates analytics_storage at once.
  const choose = (choice: Ga4ConsentChoice) => () => {
    setGa4Consent(choice, CONSENT_KEY);
    setAnswered(true);
  };

  return (
    <Snackbar
      open={visible}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      sx={{ maxWidth: { xs: "100%", sm: 480 }, mb: { xs: 8, sm: 2 } }}
    >
      <Paper
        elevation={6}
        sx={{
          p: 2,
          overflow: "hidden",
          position: "relative",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
        }}
      >
        <Box
          component="span"
          sx={{
            zIndex: 1,
            opacity: 0.25,
            top: "-2.5rem",
            right: "-5rem",
            fontSize: "11rem",
            position: "absolute",
            pointerEvents: "none",
          }}
        >
          🍪
        </Box>

        <Typography
          variant="body2"
          sx={{ position: "relative", zIndex: 2, color: "text.secondary" }}
        >
          <Trans
            t={t}
            i18nKey="cookiePolicy.message"
            components={{
              privacyLink: (
                <MuiLink
                  component={RouterLink}
                  to={localizedPath(routes.privacyPolicy)}
                  underline="hover"
                  sx={{ color: "primary.main" }}
                />
              ),
            }}
          />
        </Typography>

        <Box sx={{ mt: 2, display: "flex", gap: 1, position: "relative", zIndex: 2 }}>
          <Button
            variant="outlined"
            color="primary"
            size="small"
            onClick={choose("declined")}
          >
            {t("cookiePolicy.decline")}
          </Button>
          <Button
            variant="contained"
            color="primary"
            size="small"
            onClick={choose("accepted")}
          >
            {t("cookiePolicy.ok")}
          </Button>
        </Box>
      </Paper>
    </Snackbar>
  );
};

export default CookiePolicy;
