import RuleIcon from "@mui/icons-material/Rule";
import ScienceIcon from "@mui/icons-material/ScienceOutlined";
import SettingsIcon from "@mui/icons-material/Settings";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import { useTranslation } from "react-i18next";

import {
  AdminPanelSettings,
  Article as ArticleIcon,
  Business as BusinessIcon,
  Dashboard as DashboardIcon,
  ExpandLess,
  ExpandMore,
  HelpOutlineOutlined as HelpOutlineIcon,
  Menu as MenuIcon,
  People as PeopleIcon,
} from "@mui/icons-material";
import {
  AppBar,
  Box,
  Collapse,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
} from "@mui/material";
import { Fragment, useEffect, useState } from "react";
import Logo from "src/components/shared/Logo";
import { Outlet, useLocation, useNavigate } from "react-router-dom";

import DashboardBreadcrumbs from "./features/DashboardBreadcrumbs/DashboardBreadcrumbs";
import { useKeptDemoResult } from "./features/useKeptDemoResult";
import { InstallAppModal } from "src/components/Modals/InstallAppModal/InstallAppModal";
import ScrollToTopButton from "src/components/shared/ScrollToTopButton";
import SettingsMenuButton from "src/components/shared/SettingsMenuButton";
import UserAccountMenuButton from "src/components/shared/UserAccountButton";
import APP_CONSTANTS from "src/application/shared/app_constants";
import { UserRole } from "src/shared/types/user";
import { hasAdminRights } from "src/shared/utils/getUserRoles";
import { routes } from "../../../application/routes";
import { useApplicationContext } from "../../../application/store/Provider";
import { primaryAlpha } from "src/application/shared/themes";
import { useIsRtl } from "@yasserzakywafaa/client-core/web/i18n";
import { InsideMainLandmark } from "src/components/shared/Page/MainLandmark";

const DRAWER_WIDTH = 240;
const APP_BAR_HEIGHT = 64; // Material-UI default Toolbar height

interface DashboardMenuItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  hide?: boolean;
  disabled?: boolean;
  subItems?: DashboardMenuItem[];
  requiresRole?: UserRole;
}

const navItemSx = {
  minHeight: 40,
  py: 0.5,
  px: 1.5,
  mb: 0.25,
  borderRadius: 1,
  color: "text.secondary",
  "& .MuiListItemIcon-root": { color: "inherit" },
  "& .MuiSvgIcon-root": { fontSize: 20 },
  "& .MuiListItemText-primary": { fontSize: "0.9375rem", fontWeight: 500 },
  "&:hover": { color: "text.primary" },
  "&.Mui-selected, &.Mui-selected:hover": {
    color: "primary.main",
    bgcolor: primaryAlpha(0.1),
    "& .MuiListItemText-primary": { fontWeight: 600 },
  },
} as const;

const DashboardLayout = () => {
  const { t } = useTranslation("dashboard");
  const isRtl = useIsRtl();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isInstallAppDialogOpen, setIsInstallAppDialogOpen] = useState(false);
  const [openMenuItem, setOpenMenuItem] = useState<string | null>(() =>
    location.pathname.startsWith(routes.dashboard.admin.base) ? routes.dashboard.admin.base : null,
  );
  // also when a link or a redirect leads there
  const inAdmin = location.pathname.startsWith(routes.dashboard.admin.base);
  useEffect(() => {
    if (inAdmin) setOpenMenuItem(routes.dashboard.admin.base);
  }, [inAdmin]);

  const {
    store: { state },
  } = useApplicationContext();

  const { auth } = state;
  const user = auth.user;
  useKeptDemoResult(user?.workspaceId);

  const menuItems: DashboardMenuItem[] = [
    {
      label: t("nav.overview"),
      path: routes.dashboard.base,
      icon: <DashboardIcon />,
    },
    {
      label: t("nav.workspace"),
      path: routes.dashboard.workspace,
      icon: <BusinessIcon />,
    },
    {
      label: t("nav.projects"),
      path: routes.dashboard.projects.base,
      icon: <ArticleIcon />,
    },
    {
      label: t("nav.marketPrices"),
      path: routes.dashboard.marketPrices,
      icon: <ShowChartIcon />,
    },
    {
      label: t("nav.steelRules"),
      path: routes.dashboard.steelRules,
      icon: <RuleIcon />,
      hide: !APP_CONSTANTS.STEEL_RULES_FOR_USERS,
    },
    {
      label: t("nav.howItWorks"),
      path: routes.dashboard.howItWorks,
      icon: <HelpOutlineIcon />,
    },
    {
      label: t("nav.admin"),
      path: routes.dashboard.admin.base,
      icon: <AdminPanelSettings />,
      requiresRole: UserRole.admin,
      subItems: [
        {
          label: t("nav.users"),
          path: routes.dashboard.admin.users.base,
          icon: <PeopleIcon />,
        },
        {
          label: t("nav.projects"),
          path: routes.dashboard.admin.projects.base,
          icon: <ArticleIcon />,
        },
        {
          label: t("admin.workspaces.title"),
          path: routes.dashboard.admin.workspaces,
          icon: <BusinessIcon />,
        },
        {
          label: t("admin.demos.title"),
          path: routes.dashboard.admin.demos.base,
          icon: <ScienceIcon />,
        },
        {
          label: t("admin.settings.title"),
          path: routes.dashboard.admin.settings(""),
          icon: <SettingsIcon />,
        },
      ],
    },
  ];
  const isAdmin = hasAdminRights(user);

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  const handleMenuItemClick = (item: DashboardMenuItem) => {
    if (item.subItems) {
      // If the item has sub-items, toggle its open state
      setOpenMenuItem((prevOpenMenuItem) =>
        prevOpenMenuItem === item.path ? null : item.path,
      );
    } else {
      // If the item does not have sub-items, navigate to its path
      setMobileOpen(false);
      navigate(item.path);
    }
  };

  const drawer = (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      <Toolbar
        className="dashboard-sidebar-toolbar"
        sx={{
          display: "flex",
          alignItems: "center",
          px: "20px !important",
          minHeight: "64px !important",
        }}
      >
        <Logo />
      </Toolbar>

      <List sx={{ flexGrow: 1, px: 1 }} disablePadding>
        {menuItems.map((item) => {
          if (item.hide) {
            return null;
          }
          const isActive =
            item.path === routes.dashboard.base
              ? location.pathname === item.path
              : location.pathname.startsWith(item.path);
          const isAdminItem = item.requiresRole === UserRole.admin;
          return !isAdminItem || isAdmin ? (
            <Fragment key={item.path}>
              <ListItem disablePadding>
                <ListItemButton
                  disabled={item.disabled}
                  selected={isActive}
                  onClick={() => handleMenuItemClick(item)}
                  aria-expanded={item.subItems ? openMenuItem === item.path : undefined}
                  sx={navItemSx}
                >
                  <ListItemIcon>
                    {item.icon}
                  </ListItemIcon>

                  <ListItemText primary={item.label} />

                  {item.subItems &&
                    (openMenuItem === item.path ? <ExpandLess /> : <ExpandMore />)}
                </ListItemButton>
              </ListItem>
              {item.subItems && (
                <Collapse
                  in={openMenuItem === item.path}
                  timeout="auto"
                  unmountOnExit
                >
                  <List component="div" dense>
                    {item.subItems?.map((subItem) => {
                      return (
                        <ListItem key={subItem.path} disablePadding>
                          <ListItemButton
                            sx={{ ...navItemSx, paddingInlineStart: 3 }}
                            disabled={subItem.disabled}
                            selected={location.pathname.includes(subItem.path)}
                            onClick={() => handleMenuItemClick(subItem)}
                          >
                            <ListItemIcon>{subItem.icon}</ListItemIcon>
                            <ListItemText primary={subItem.label} />
                          </ListItemButton>
                        </ListItem>
                      );
                    })}
                  </List>
                </Collapse>
              )}
            </Fragment>
          ) : null;
        })}
      </List>

      <Box>
        <Divider orientation="horizontal" flexItem sx={{ my: 1, mx: "1rem" }} />

        <Box
          sx={{
            p: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            
          }}
        >
          {user && (
            <>
              <UserAccountMenuButton
                user={user}
                handleSetDrawer={handleDrawerToggle}
              />
              <SettingsMenuButton
                setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
              />
            </>
          )}
        </Box>
      </Box>
    </Box>
  );

  if (!auth.isAuthenticated || !user) {
    return null;
  }

  return (
    <>
      <Box
        sx={{
          display: "flex",
          minHeight: "100vh",
          position: "relative",
          direction: isRtl ? "rtl" : "ltr",
        }}
      >
        {/* AppBar for mobile */}
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
            marginInlineStart: { md: `${DRAWER_WIDTH}px` },
            backgroundColor: "background.default",
            color: "text.primary",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Toolbar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <DashboardBreadcrumbs />
            </Box>

            <IconButton
              color="inherit"
              aria-label="open drawer"
              edge="start"
              onClick={handleDrawerToggle}
              sx={{ marginInlineStart: 1, marginInlineEnd: -1, display: { md: "none" } }}
            >
              <MenuIcon />
            </IconButton>
          </Toolbar>
        </AppBar>

        {/* Sidebar Drawer */}
        <Box
          component="nav"
          sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}
        >
          {/* Mobile drawer */}
          <Drawer
            anchor={isRtl ? "right" : "left"}
            open={mobileOpen}
            onClose={handleDrawerToggle}
            sx={{
              display: { xs: "block", md: "none" },
              "& .MuiDrawer-paper": {
                width: DRAWER_WIDTH,
              },
            }}
          >
            {drawer}
          </Drawer>

          {/* Desktop drawer */}
          <Drawer
            variant="permanent"
            anchor={isRtl ? "right" : "left"}
            sx={{
              display: { xs: "none", md: "block" },
              "& .MuiDrawer-paper": {
                width: DRAWER_WIDTH,
                backgroundColor: "background.paper",
              },
            }}
            open
          >
            {drawer}
          </Drawer>
        </Box>

        {/* Main content */}
        <Box
          className="dashboard-main"
          component="main"
          sx={{
            alignSelf: "end",
            flexGrow: 1,
            p: { xs: 2, sm: 3 },
            minWidth: 0,
            width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
            mt: { xs: `${APP_BAR_HEIGHT}px`, md: 0 },
            height: `calc(100vh - ${APP_BAR_HEIGHT}px)`,
            // Pages bring their own Container; the padding above is the only gutter.
            "& > .MuiContainer-root": { px: 0, pt: 0 },
          }}
        >
          <ScrollToTopButton />
          <InsideMainLandmark>
            <Outlet />
          </InsideMainLandmark>
        </Box>

        <InstallAppModal
          isInstallAppDialogOpen={isInstallAppDialogOpen}
          setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
        />
      </Box>
    </>
  );
};

export default DashboardLayout;
