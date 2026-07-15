import {
  AutoFixHighOutlined,
  HelpOutlineOutlined,
  LockOpenOutlined,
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
import { useDeviceSize } from "@yasserzakywafaa/client-core/web";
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
                <Typography variant="body2">Create Project</Typography>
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
                <Typography variant="body2">How It Works</Typography>
              </MenuItem>
            </MenuList>
          </Box>

          <Box
            sx={{
              gap: 0.5,
              alignItems: "center",
              display: { xs: "none", md: "flex" },
            }}
          >
            {auth.isAuthenticated ? (
              <UserAccountMenuButton user={auth.user as User} />
            ) : (
              <>
                <Button
                  variant="text"
                  sx={{ ...buttonHoverStyleSecondary }}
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
                    sx={{ mr: 0.5 }}
                  />

                  <Typography variant="body2" sx={{ color: "text.primary" }}>
                    Register
                  </Typography>
                </Button>

                <Button
                  variant="text"
                  sx={{ ...buttonHoverStyleSecondary }}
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
                    sx={{ mr: 0.5 }}
                  />

                  <Typography variant="body2" sx={{ color: "text.primary" }}>
                    Login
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
