import { Dispatch, ReactNode, SetStateAction } from "react";
import { ListItemButton, ListItemIcon, ListItemText } from "@mui/material";
import { InstallMobileOutlined, RefreshOutlined, Settings } from "@mui/icons-material";

import { LanguageSwitcher } from "@yasserzakywafaa/client-core/web/i18n";
import { SettingsPanel, SettingsPanelRow, ThemeSwitcher } from "@yasserzakywafaa/client-core/web";
import { SupportedLang } from "@yasserzakywafaa/client-core";
import { primaryColor } from "src/application/shared/themes";
import { useApplicationContext } from "src/application/store/Provider";
import { useDetectBrowserType } from "src/shared/hooks/useDetectBrowserType";
import { useLocaleContext } from "@yasserzakywafaa/client-core/web/i18n";
import { useTranslation } from "react-i18next";

export interface SettingsMenuButtonProps {
  children?: ReactNode;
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

  const handleOnLanguageChange = async (lang: SupportedLang) => {
    changeLocale(lang);
    const user = auth.user;
    if (user) {
      await handleUpdateUserInfoInApplication({
        preferences: { ...user.preferences, languagePreference: lang },
      });
    }
  };

  return (
    <SettingsPanel
      id="settings-button"
      label={t("settings.menu")}
      icon={
        <>
          <Settings fontSize="medium" color="secondary" />
          {props.children}
        </>
      }
    >
      {(close) => (
        <>
          <ThemeSwitcher
            wipe
            value={themePreference}
            onChange={handleThemePreferenceChange}
            t={t}
            accentColor={primaryColor}
          />
          <SettingsPanelRow label={t("settings.language")}>
            <LanguageSwitcher
              variant="segmented"
              label={t("settings.language")}
              onLanguageChange={handleOnLanguageChange}
            />
          </SettingsPanelRow>
          {!isInStandaloneMode && (
            <ListItemButton
              onClick={() => {
                close();
                props.setIsInstallAppDialogOpen(true);
              }}
            >
              <ListItemIcon>
                <InstallMobileOutlined fontSize="medium" color="secondary" />
              </ListItemIcon>
              <ListItemText primary={t("settings.install")} />
            </ListItemButton>
          )}
          <ListItemButton onClick={() => window.location.reload()}>
            <ListItemIcon>
              <RefreshOutlined fontSize="medium" color="secondary" />
            </ListItemIcon>
            <ListItemText primary={t("settings.refreshApp")} />
          </ListItemButton>
        </>
      )}
    </SettingsPanel>
  );
};

export default SettingsMenuButton;
