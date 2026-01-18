import * as React from "react";

import { Box, Divider, ListItemIcon, Typography } from "@mui/material";
import {
  Dashboard as DashboardIcon,
  LogoutOutlined,
  PersonOutlined,
  WebStoriesOutlined,
} from "@mui/icons-material";

import END_POINTS from "src/application/shared/endpoints";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { Notify } from "./Notification/Notification";
import ProfileAvatar from "./ProfileAvatar";
import { User } from "src/shared/types/user";
import axios from "axios";
import { primaryColor } from "src/application/shared/themes";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useNavigate } from "react-router-dom";

interface UserAccountMenuButtonProps {
  user: User;
}

const UserAccountMenuButton = (props: UserAccountMenuButtonProps) => {
  const navigate = useNavigate();
  const {
    manager: { handleSetAuthInfo },
  } = useApplicationContext();

  const { user } = props;
  const [element, setElement] = React.useState<null | HTMLElement>(null);

  if (!user) return;

  const userFullName = `${user.name.givenName} ${user.name.familyName.charAt(
    0,
  )}.`;

  const isOpen = Boolean(element);

  const handleMenuButtonClick = (event: React.MouseEvent<HTMLElement>) => {
    setElement(event.currentTarget);
  };

  const handleCloseMenu = () => setElement(null);

  const handleOnProfileClick = () => {
    user && navigate(routes.dashboard.users.userById(user._id));
    handleCloseMenu();
  };

  const handleOnMyProjectsClick = () => {
    user && navigate(routes.dashboard.users.userProjects(user._id));
    handleCloseMenu();
  };

  const handleOnDashboardClick = () => {
    navigate(routes.dashboard.base);
    handleCloseMenu();
  };

  const handleOnLogoutClick = async () => {
    await axios.post(
      END_POINTS.AUTH.LOGOUT,
      {
        method: "POST",
      },
      {
        withCredentials: true,
      },
    );

    handleSetAuthInfo({
      isAuthenticated: false,
      user: null,
    });
    Notify({
      type: "info",
      content: "Logged out",
    });

    navigate(routes.features);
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
        id="user-account-button"
        aria-haspopup="true"
        aria-expanded={isOpen ? "true" : undefined}
        aria-controls={isOpen ? "user-account-menu" : undefined}
        sx={{
          display: "flex",
          alignItems: "center",
          cursor: "pointer",
        }}
        onClick={handleMenuButtonClick}
      >
        <ProfileAvatar
          user={user}
          avatarSize={{ width: 25, height: 25 }}
          verifiedBadgeSize={14}
        />

        <Typography
          variant="body1"
          sx={{
            maxWidth: "100px",
            overflowX: "hidden",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            "&.MuiTypography-root:hover": {
              color: primaryColor,
            },
          }}
          marginLeft={1}
        >
          {userFullName}
        </Typography>
      </Box>

      <Menu
        open={isOpen}
        anchorEl={element}
        disableScrollLock
        id="user-account-menu"
        MenuListProps={{
          "aria-labelledby": "user-account-button",
        }}
        variant="menu"
        onClose={handleCloseMenu}
      >
        <MenuItem
          sx={{ ...buttonHoverStylePrimary }}
          onClick={handleOnProfileClick}
        >
          <ListItemIcon>
            <PersonOutlined
              fontSize="medium"
              color="secondary"
              sx={{ mr: 1 }}
            />
          </ListItemIcon>
          <Typography variant="body1" color="text.primary">
            Profile
          </Typography>
        </MenuItem>

        <MenuItem
          sx={{ ...buttonHoverStylePrimary }}
          onClick={handleOnMyProjectsClick}
        >
          <ListItemIcon>
            <WebStoriesOutlined
              fontSize="medium"
              color="secondary"
              sx={{ mr: 1 }}
            />
          </ListItemIcon>
          <Typography variant="body1">My Projects</Typography>
        </MenuItem>

        <>
          <Divider />

          <MenuItem
            sx={{ ...buttonHoverStylePrimary }}
            onClick={handleOnDashboardClick}
          >
            <ListItemIcon>
              <DashboardIcon
                fontSize="medium"
                color="secondary"
                sx={{ mr: 1 }}
              />
            </ListItemIcon>
            <Typography variant="body1">Dashboard</Typography>
          </MenuItem>
        </>

        {user && (
          <>
            <Divider />

            <MenuItem
              sx={{ ...buttonHoverStylePrimary }}
              onClick={handleOnLogoutClick}
            >
              <ListItemIcon>
                <LogoutOutlined
                  fontSize="medium"
                  color="error"
                  sx={{ mr: 1 }}
                />
              </ListItemIcon>

              <Typography variant="body1" color="error">
                Logout
              </Typography>
            </MenuItem>
          </>
        )}
      </Menu>
    </>
  );
};

export default UserAccountMenuButton;
