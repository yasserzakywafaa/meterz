import * as React from "react";

import { Box, Divider, ListItemIcon, ListSubheader, Typography } from "@mui/material";
import { Dispatch, SetStateAction } from "react";
import {
  CheckRounded,
  DarkModeOutlined,
  InstallMobileOutlined,
  LightModeOutlined,
  RefreshOutlined,
  Settings,
  SettingsBrightnessOutlined,
} from "@mui/icons-material";

import { LanguageSwitcher } from "@yasserzakywafaa/client-core/web/i18n";
import { useThemeSwitcher } from "@yasserzakywafaa/client-core/web";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { SupportedLang } from "@yasserzakywafaa/client-core";
import { primaryColor } from "src/application/shared/themes";
import { useApplicationContext } from "src/application/store/Provider";
import { useDetectBrowserType } from "@yasserzakywafaa/client-core/web";
import { useLocaleContext } from "@yasserzakywafaa/client-core/web/i18n";
import { useTranslation } from "react-i18next";

const THEME_ICONS = {
  system: <SettingsBrightnessOutlined fontSize="medium" color="secondary" />,
  light: <LightModeOutlined fontSize="medium" color="secondary" />,
  dark: <DarkModeOutlined fontSize="medium" color="secondary" />,
};

export interface SettingsMenuButtonProps {
  children?: JSX.Element;
  setIsInstallAppDialogOpen: Dispatch<SetStateAction<boolean>>;
}

const SettingsMenuButton = (props: SettingsMenuButtonProps) => {
  const { t } = useTranslation("common");
  const {
    store: {
      state: { themePreference, auth },
    },
    manager: { handleThemePreferenceChange, handleUpdateUserInfoInApplication },
  } = useApplicationContext();
  const { isInStandaloneMode } = useDetectBrowserType();
  const { changeLocale } = useLocaleContext();
  const [element, setElement] = React.useState<null | HTMLElement>(null);
  // Headless client-core theme state: each option is its own menu item so arrow keys reach it.
  const theme = useThemeSwitcher({ value: themePreference, onChange: handleThemePreferenceChange, t });
  const themeHeadingId = React.useId();
  // MUI activates menu items on every Enter keydown; drop auto-repeat so a held Enter
  // (e.g. the one that opened the menu) cannot pick a theme or trigger an action.
  const stopEnterRepeat = (event: { key: string; repeat: boolean; preventDefault: () => void; stopPropagation: () => void }) => {
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const isOpen = Boolean(element);

  const handleMenuButtonClick = (event: React.MouseEvent<HTMLElement>) => {
    setElement(event.currentTarget);
  };

  const handleCloseMenu = () => setElement(null);

  const handleOnInstallClick = () => {
    props.setIsInstallAppDialogOpen(true);
  };

  const handleOnRefreshClick = () => {
    window.location.reload();
  };

  const handleOnLanguageChange = async (lang: SupportedLang) => {
    changeLocale(lang);
    const user = auth.user;
    if (user) {
      await handleUpdateUserInfoInApplication({
        preferences: { ...user.preferences, languagePreference: lang },
      });
    }
  };

  const buttonHoverStylePrimary = {
    "&:hover": {
      "& .MuiTypography-root": {
        color: primaryColor,
      },
      "& .MuiSvgIcon-root": {
        color: primaryColor,
      },
    },
  };

  return (
    <>
      <Box
        component="button"
        type="button"
        id="settings-button"
        aria-label={t("settings.menu")}
        aria-haspopup="true"
        aria-expanded={isOpen ? "true" : undefined}
        aria-controls={isOpen ? "settings-menu" : undefined}
        sx={{
          border: 0,
          p: 0,
          bgcolor: "transparent",
          color: "inherit",
          font: "inherit",
          display: "flex",
          alignItems: "center",
          cursor: "pointer",
        }}
        onClick={handleMenuButtonClick}
      >
        <Settings fontSize="medium" color="secondary" />

        {props.children}
      </Box>

      <Menu
        open={isOpen}
        anchorEl={element}
        disableScrollLock
        id="settings-menu"
        slotProps={{ list: { "aria-labelledby": "settings-button", onKeyDownCapture: stopEnterRepeat } }}
        variant="menu"
        onClose={handleCloseMenu}
      >
        <ListSubheader role="presentation" id={themeHeadingId} disableSticky sx={{ lineHeight: "32px", bgcolor: "transparent" }}>
          {theme.label}
        </ListSubheader>
        {theme.options.map((option) => (
          <MenuItem
            key={option.value}
            role="menuitemradio"
            aria-describedby={themeHeadingId}
            aria-checked={option.selected}
            selected={option.selected}
            onClick={option.select}
            // Enter selects on press and closes on release, so a held Enter cannot reopen the menu;
            // Space selects and keeps the menu open (WAI-ARIA menu pattern).
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.dataset.enterDown = "true";
            }}
            onKeyUp={(event) => {
              if (event.key === "Enter" && event.currentTarget.dataset.enterDown) handleCloseMenu();
            }}
          >
            <ListItemIcon>{THEME_ICONS[option.value]}</ListItemIcon>
            <Typography variant="body1" sx={{ flex: 1 }}>
              {option.label}
            </Typography>
            {option.selected && <CheckRounded fontSize="small" sx={{ ml: 2 }} />}
          </MenuItem>
        ))}
        <Divider />

        <LanguageSwitcher
          styles={{ ...buttonHoverStylePrimary }}
          onLanguageChange={handleOnLanguageChange}
        />

        {!isInStandaloneMode && (
          <MenuItem
            sx={{ ...buttonHoverStylePrimary }}
            onClick={handleOnInstallClick}
          >
            <ListItemIcon>
              <InstallMobileOutlined
                fontSize="medium"
                color="secondary"
                sx={{ mr: 1 }}
              />
            </ListItemIcon>

            <Typography variant="body1">{t("settings.install")}</Typography>
          </MenuItem>
        )}

        <MenuItem
          sx={{ ...buttonHoverStylePrimary }}
          onClick={handleOnRefreshClick}
        >
          <RefreshOutlined fontSize="medium" color="secondary" sx={{ mr: 1 }} />
          <Typography variant="body1">{t("settings.refreshApp")}</Typography>
        </MenuItem>
      </Menu>
    </>
  );
};

export default SettingsMenuButton;
