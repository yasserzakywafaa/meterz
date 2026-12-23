import { Close, Menu as MenuIcon } from "@mui/icons-material";
import { Box, Button, Divider, Drawer, IconButton, List, ListItemButton, ListItemText } from "@mui/material";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useIsRtl, useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";

import { Authentication } from "src/application/store/state";
import { routes } from "src/application/routes";
import Logo from "../../Logo";
import { PagesMatch } from "../ApplicationBar";
import { NAV_ITEMS } from "../navItems";
import SettingsMenuButton from "../../SettingsMenuButton";
import { User } from "src/shared/types/user";
import UserAccountMenuButton from "../../UserAccountButton";
import { trackEvent } from "src/shared/utils/ga4";

interface ApplicationBarMobileViewParams {
  auth: Authentication;
  isDrawerOpen: boolean;
  pagesMatch: PagesMatch;
  handleSetDrawer: (newState: boolean) => () => void;
  handleToggleLoginModal: () => void;
  handleToggleRegisterModal: () => void;
  setIsInstallAppDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleOnMenuItemClick: (sectionId: string) => () => void;
}

const ApplicationBarMobileView = ({
  auth,
  pagesMatch,
  isDrawerOpen,
  handleSetDrawer,
  handleToggleLoginModal,
  handleToggleRegisterModal,
  setIsInstallAppDialogOpen,
  handleOnMenuItemClick,
}: ApplicationBarMobileViewParams) => {
  const { t } = useTranslation("common");
  const isRtl = useIsRtl();
  const localizedPath = useLocalizedPath();
  const links = [
    ...NAV_ITEMS,
    { id: "contact", label: "nav.contact", segment: routes.contact, path: undefined, match: "isContactPage" as const },
  ];

  return (
    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
      <Logo />

      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Button variant="contained" size="small" onClick={handleOnMenuItemClick("create")}>
          {t("nav.createProject")}
        </Button>
        <IconButton
          aria-label={t("nav.menu")}
          aria-expanded={isDrawerOpen}
          onClick={handleSetDrawer(true)}
          sx={{ color: "text.primary", width: 44, height: 44, marginInlineEnd: -1 }}
        >
          <MenuIcon />
        </IconButton>
      </Box>

      <Drawer
        anchor={isRtl ? "left" : "right"}
        open={isDrawerOpen}
        onClose={handleSetDrawer(false)}
        slotProps={{ paper: { sx: { width: "min(340px, 88vw)" } } }}
      >
        <Box component="nav" sx={{ display: "flex", flexDirection: "column", flexGrow: 1, p: 2 }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", px: 1, mb: 1 }}>
            <Logo onClick={handleSetDrawer(false)} />
            <IconButton aria-label={t("close")} onClick={handleSetDrawer(false)} sx={{ width: 44, height: 44 }}>
              <Close />
            </IconButton>
          </Box>

          <List>
            {links.map(({ id, label, segment, path, match }) => (
              <ListItemButton
                key={id}
                component={Link}
                to={path ?? localizedPath(segment ?? "")}
                selected={pagesMatch[match]}
                onClick={handleOnMenuItemClick(id)}
                sx={{ minHeight: 48, borderRadius: 1, px: 1.5 }}
              >
                <ListItemText primary={t(label)} slotProps={{ primary: { sx: { fontWeight: 500 } } }} />
              </ListItemButton>
            ))}
          </List>

          <Box sx={{ mt: "auto", display: "grid", gap: 1.5 }}>
            {auth.isAuthenticated ? (
              <UserAccountMenuButton user={auth.user as User} />
            ) : (
              <>
                <Button
                  variant="contained"
                  size="large"
                  onClick={() => {
                    trackEvent("sign_up", { method: "modal_open", source: "app_bar_mobile" });
                    handleToggleRegisterModal();
                  }}
                >
                  {t("nav.register")}
                </Button>
                <Button
                  variant="outlined"
                  size="large"
                  onClick={() => {
                    trackEvent("login", { method: "modal_open", source: "app_bar_mobile" });
                    handleToggleLoginModal();
                  }}
                >
                  {t("nav.login")}
                </Button>
              </>
            )}
            <Divider />
            <SettingsMenuButton setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}>
              <Box component="span" sx={{ marginInlineStart: 1, fontSize: "1rem", color: "text.primary" }}>
                {t("settings.menu")}
              </Box>
            </SettingsMenuButton>
          </Box>
        </Box>
      </Drawer>
    </Box>
  );
};

export default ApplicationBarMobileView;
