import {
  AutoFixHighOutlined,
  ArticleOutlined,
  HelpOutlineOutlined,
  LockOpenOutlined,
  PlayCircleOutlined,
  VpnKeyOutlined,
} from "@mui/icons-material";
import { Box, Button, MenuItem, MenuList, Typography } from "@mui/material";
import {
  primaryColor,
  secondaryColorForDarkTheme,
} from "src/application/shared/themes";

import { Authentication } from "src/application/store/state";
import Logo from "../../Logo";
import { PagesMatch } from "../ApplicationBar";
import SettingsMenuButton from "../../SettingsMenuButton";
import { User } from "src/shared/types/user";
import UserAccountMenuButton from "../../UserAccountButton";
import useDeviceSize from "src/shared/hooks/useDeviceSize";
import { useTranslation } from "react-i18next";
import { trackEvent } from "src/shared/utils/ga4";

interface ApplicationBarDesktopViewParams {
  auth: Authentication;
  pagesMatch: PagesMatch;
  handleToggleLoginModal: () => void;
  handleToggleRegisterModal: () => void;
  setIsInstallAppDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleOnMenuItemClick: (sectionId: string) => () => void;
}

const ApplicationBarDesktopView = (props: ApplicationBarDesktopViewParams) => {
  const {
    auth,
    handleToggleLoginModal,
    handleToggleRegisterModal,
    setIsInstallAppDialogOpen,
    handleOnMenuItemClick,
  } = props;
  const { t } = useTranslation("common");
  const { isDesktop } = useDeviceSize();

  const buttonHoverStylePrimary = {
    "&:hover": {
      "& .MuiTypography-root": {
        color: secondaryColorForDarkTheme,
      },
      "& .MuiSvgIcon-root": {
        color: secondaryColorForDarkTheme,
      },
    },
  };

  const buttonHoverStyleSecondary = {
    "&:hover": {
      "& .MuiTypography-root": {
        color: primaryColor,
      },
      "& .MuiSvgIcon-root": {
        color: primaryColor,
      },
    },
  };

  const authNavButtonSx = {
    ...buttonHoverStyleSecondary,
    whiteSpace: "nowrap",
    flexShrink: 0,
    minWidth: "auto",
  };

  const authNavLabelSx = {
    color: "text.primary",
    whiteSpace: "nowrap",
  };

  return (
    <>
      {isDesktop && (
        <>
          <Box
            role="menu"
            sx={{
              display: { xs: "none", md: "flex" },
              justifyContent: "space-between",
              alignItems: "center",
              width: "100%",
            }}
          >
            <MenuList
              disablePadding
              sx={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: 0.5,
                flexWrap: "wrap",
              }}
            >
              <MenuItem
                className={`menu-item`}
                sx={{ ...buttonHoverStylePrimary }}
                onClick={handleOnMenuItemClick("features")}
              >
                <Logo
                  style={{
                    width: "50px",
                    height: "50px",
                  }}
                />
              </MenuItem>

              <MenuItem
                className={`menu-item`}
                sx={{
                  py: "6px",
                  px: "6px",
                  ...buttonHoverStylePrimary,
                }}
                onClick={handleOnMenuItemClick("create")}
              >
                <AutoFixHighOutlined
                  fontSize="small"
                  color="primary"
                  sx={{ mr: 0.5 }}
                />
                <Typography variant="body2">{t("nav.createProject")}</Typography>
              </MenuItem>

              <MenuItem
                className={`menu-item`}
                sx={{
                  py: "6px",
                  px: "6px",
                  ...buttonHoverStylePrimary,
                }}
                onClick={handleOnMenuItemClick("demo")}
              >
                <PlayCircleOutlined
                  fontSize="small"
                  color="primary"
                  sx={{ mr: 0.5 }}
                />
                <Typography variant="body2">{t("nav.demo")}</Typography>
              </MenuItem>

              <MenuItem
                className={`menu-item`}
                sx={{
                  py: "6px",
                  px: "6px",
                  ...buttonHoverStylePrimary,
                }}
                onClick={handleOnMenuItemClick("how-it-works")}
              >
                <HelpOutlineOutlined
                  fontSize="small"
                  color="primary"
                  sx={{ mr: 0.5 }}
                />
                <Typography variant="body2">{t("nav.howItWorks")}</Typography>
              </MenuItem>

              <MenuItem
                className={`menu-item`}
                sx={{
                  py: "6px",
                  px: "6px",
                  ...buttonHoverStylePrimary,
                }}
                onClick={handleOnMenuItemClick("blog")}
              >
                <ArticleOutlined
                  fontSize="small"
                  color="primary"
                  sx={{ mr: 0.5 }}
                />
                <Typography variant="body2">{t("nav.blog")}</Typography>
              </MenuItem>
            </MenuList>
          </Box>

          <Box
            sx={{
              gap: 0.5,
              alignItems: "center",
              display: { xs: "none", md: "flex" },
              flexShrink: 0,
            }}
          >
            {auth.isAuthenticated ? (
              <UserAccountMenuButton user={auth.user as User} />
            ) : (
              <>
                <Button
                  variant="text"
                  sx={authNavButtonSx}
                  onClick={() => {
                    trackEvent("sign_up", {
                      method: "modal_open",
                      source: "app_bar_desktop",
                    });
                    handleToggleRegisterModal();
                  }}
                >
                  <LockOpenOutlined
                    fontSize="small"
                    color="secondary"
                    sx={{ mr: 0.5, flexShrink: 0 }}
                  />

                  <Typography variant="body2" sx={authNavLabelSx}>
                    {t("nav.register")}
                  </Typography>
                </Button>

                <Button
                  variant="text"
                  sx={authNavButtonSx}
                  onClick={() => {
                    trackEvent("login", {
                      method: "modal_open",
                      source: "app_bar_desktop",
                    });
                    handleToggleLoginModal();
                  }}
                >
                  <VpnKeyOutlined
                    fontSize="small"
                    color="secondary"
                    sx={{ mr: 0.5, flexShrink: 0 }}
                  />

                  <Typography variant="body2" sx={authNavLabelSx}>
                    {t("nav.login")}
                  </Typography>
                </Button>
              </>
            )}

            <SettingsMenuButton
              setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
            />
          </Box>
        </>
      )}
    </>
  );
};

export default ApplicationBarDesktopView;
