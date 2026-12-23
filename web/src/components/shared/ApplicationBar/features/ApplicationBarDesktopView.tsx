import { Box, Button } from "@mui/material";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";

import { Authentication } from "src/application/store/state";
import Logo from "../../Logo";
import { PagesMatch } from "../ApplicationBar";
import { NAV_ITEMS } from "../navItems";
import SettingsMenuButton from "../../SettingsMenuButton";
import { User } from "src/shared/types/user";
import UserAccountMenuButton from "../../UserAccountButton";
import { trackEvent } from "src/shared/utils/ga4";

interface ApplicationBarDesktopViewParams {
  auth: Authentication;
  pagesMatch: PagesMatch;
  handleToggleLoginModal: () => void;
  handleToggleRegisterModal: () => void;
  setIsInstallAppDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleOnMenuItemClick: (sectionId: string) => () => void;
}

const ApplicationBarDesktopView = ({
  auth,
  pagesMatch,
  handleToggleLoginModal,
  handleToggleRegisterModal,
  setIsInstallAppDialogOpen,
  handleOnMenuItemClick,
}: ApplicationBarDesktopViewParams) => {
  const { t } = useTranslation("common");
  const localizedPath = useLocalizedPath();

  return (
    <Box sx={{ display: { xs: "none", md: "flex" }, alignItems: "center", width: "100%", gap: 4 }}>
      <Logo onClick={() => trackEvent("nav_click", { section: "features", source: "app_bar" })} />

      <Box component="nav" sx={{ display: "flex", gap: 0.5, flexGrow: 1 }}>
        {NAV_ITEMS.map(({ id, label, segment, path, match }) => (
          <Button
            key={id}
            component={Link}
            to={path ?? localizedPath(segment ?? "")}
            color="inherit"
            aria-current={pagesMatch[match] ? "page" : undefined}
            onClick={handleOnMenuItemClick(id)}
            sx={{
              px: 1.5,
              fontWeight: 500,
              color: "text.secondary",
              "&:hover": { color: "text.primary", bgcolor: "transparent" },
              "&[aria-current=page]": { color: "text.primary", fontWeight: 600 },
            }}
          >
            {t(label)}
          </Button>
        ))}
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0 }}>
        <SettingsMenuButton setIsInstallAppDialogOpen={setIsInstallAppDialogOpen} />

        {auth.isAuthenticated ? (
          <UserAccountMenuButton user={auth.user as User} />
        ) : (
          <>
            <Button
              color="inherit"
              onClick={() => {
                trackEvent("login", { method: "modal_open", source: "app_bar_desktop" });
                handleToggleLoginModal();
              }}
            >
              {t("nav.login")}
            </Button>
            <Button
              color="inherit"
              onClick={() => {
                trackEvent("sign_up", { method: "modal_open", source: "app_bar_desktop" });
                handleToggleRegisterModal();
              }}
            >
              {t("nav.register")}
            </Button>
          </>
        )}
        <Button variant="contained" sx={{ marginInlineStart: 1 }} onClick={handleOnMenuItemClick("create")}>
          {t("nav.createProject")}
        </Button>
      </Box>
    </Box>
  );
};

export default ApplicationBarDesktopView;
