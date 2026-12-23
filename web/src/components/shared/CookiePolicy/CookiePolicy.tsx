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
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      sx={{ left: { xs: 8, sm: 16 }, right: { xs: 8, sm: 16 }, bottom: { xs: 8, sm: 16 }, transform: { xs: "none", sm: "none" }, width: "auto" }}
    >
      <Paper
        elevation={0}
        sx={{
          p: { xs: 1.5, md: 2 },
          width: "100%",
          maxWidth: 960,
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          alignItems: { md: "center" },
          gap: { xs: 1.5, md: 3 },
          border: 1,
          borderColor: "divider",
          boxShadow: "0 8px 24px -8px rgba(9, 20, 32, 0.28)",
        }}
      >
        <Typography
          variant="body2"
          sx={{ color: "text.secondary", fontSize: { xs: "0.8125rem", md: "0.875rem" } }}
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

        <Box sx={{ display: "flex", gap: 1, flexShrink: 0 }}>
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
