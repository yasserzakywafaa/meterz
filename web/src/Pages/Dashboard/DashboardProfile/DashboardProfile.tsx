import "./DashboardProfile.scss";

import {
  ArticleOutlined,
  DeleteOutlined,
  ModeNightOutlined,
  VisibilityOutlined,
  WbSunnyOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Container,
  Grid,
  Switch,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { User, UserStatus } from "src/shared/types/user";
import { Workspace } from "src/shared/types/workspace";
import { useEffect, useState } from "react";
import axios from "axios";
import END_POINTS from "src/application/shared/endpoints";

import { AvatarSquareStyle } from "src/application/shared/themes";
import ProfileAvatar from "src/components/shared/ProfileAvatar";
import DeleteAccountDialog from "./features/DeleteAccountDialog";
import SubscriptionSection from "./features/Subscription";
import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useApplicationContext } from "src/application/store/Provider";
import { useDashboardProfileContext } from "./store/Provider";
import { hasAdminRights } from "src/shared/utils/getUserRoles";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  formatLocalizedDate,
  localeFromLanguage,
} from "@yasserzakywafaa/client-core";

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel = ({ children, value, index }: TabPanelProps) => {
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`profile-tabpanel-${index}`}
      aria-labelledby={`profile-tab-${index}`}
    >
      {value === index && <Box sx={{ pt: 3 }}>{children}</Box>}
    </div>
  );
};

const DashboardProfilePage = () => {
  const { t, i18n } = useTranslation("dashboard");
  const locale = localeFromLanguage(i18n.language);
  const navigate = useNavigate();
  const localizedPath = useLocalizedPath();
  const { store } = useApplicationContext();
  const [activeTab, setActiveTab] = useState(0);
  const [isDeleteAccountDialogOpen, setIsDeleteAccountDialogOpen] =
    useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceMemberCount, setWorkspaceMemberCount] = useState(0);

  const {
    store: {
      state: { isDeletingAccount },
    },
    manager: {
      handleGetSubscriptionDetails,
      handleUpdateUserInfo,
      handleDeleteAccount,
    },
  } = useDashboardProfileContext();

  const { state } = store;
  const {
    auth,
    themeMode,
    auth: { isAuthenticated, user },
  } = state;

  const showDeleteAccount = user ? !hasAdminRights(user) : false;

  useEffect(() => {
    if (!user?.workspaceId || !showDeleteAccount) return;

    const loadWorkspaceContext = async () => {
      try {
        const [workspaceRes, membersRes] = await Promise.all([
          axios.get(END_POINTS.WORKSPACE.GET, { withCredentials: true }),
          axios.get(END_POINTS.WORKSPACE.GET_MEMBERS, { withCredentials: true }),
        ]);
        setWorkspace(workspaceRes.data.results as Workspace);
        setWorkspaceMemberCount(
          (membersRes.data.results as unknown[])?.length ?? 0,
        );
      } catch (error) {
        console.error("Failed to load workspace context for delete account:", error);
      }
    };

    loadWorkspaceContext();
  }, [user?.workspaceId, user?._id, showDeleteAccount]);

  useEffect(() => {
    if (user?.subscription?.id) {
      handleGetSubscriptionDetails();
    }
  }, [user]);

  if (!isAuthenticated || !user) return <></>;

  const isWorkspaceOwner =
    workspace != null && workspace.ownerId === user._id;
  const isDeleteBlockedByWorkspace =
    isWorkspaceOwner && workspaceMemberCount > 1;

  const handleOnDarkModeSwitchChange = async () => {
    await handleUpdateUserInfo({
      preferences: {
        ...user.preferences,
        theme: themeMode === "dark" ? "light" : "dark",
      },
    });
  };

  const getStatusColor = (status: UserStatus) => {
    switch (status) {
      case UserStatus.active:
        return "success";
      case UserStatus.inactive:
        return "default";
      case UserStatus.suspended:
        return "warning";
      case UserStatus.blocked:
        return "error";
      default:
        return "default";
    }
  };

  const calculateAccountAge = () => {
    const createdDate = new Date(user.createdAt);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - createdDate.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  if (!isAuthenticated || !user) return <></>;

  return (
    <Container
      className="my-profile-container"
      sx={{
        pt: 4,
        pb: 4,
      }}
    >
      {/* Enhanced Profile Header */}
      <Box
        sx={{
          mb: 4,
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          alignItems: { xs: "center", md: "center" },
          gap: 3,
        }}
      >
        <ProfileAvatar
          user={auth.user as User}
          verifiedBadgeSize={40}
          avatarSize={{ width: 120, height: 120 }}
        />
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: { xs: "center", md: "flex-start" },
            gap: 1,
          }}
        >
          <Typography variant="h4" component="h1" color="primary">
            {t("profile.greeting", { name: user?.name.givenName })}
          </Typography>
          <Box
            sx={{
              display: "flex",
              gap: 1,
              alignItems: "center",
              flexWrap: "wrap"
            }}>
            <Chip
              label={user.status.charAt(0).toUpperCase() + user.status.slice(1)}
              color={getStatusColor(user.status) as any}
              size="small"
            />
            <Chip
              label={user.role.charAt(0).toUpperCase() + user.role.slice(1)}
              color="primary"
              variant="outlined"
              size="small"
            />
          </Box>
          <Typography
            component="a"
            href={`mailto:${user.email}`}
            variant="body2"
            sx={{
              color: "text.secondary"
            }}
          >
            {user.email}
          </Typography>
        </Box>
      </Box>
      {/* Tabs Navigation */}
      <Box
        className="tabs-container"
        sx={{
          position: "sticky",
          top: { xs: "4.25rem", sm: "4.75rem" },
          zIndex: 1,
          backdropFilter: "blur(20px)",
          boxShadow: AvatarSquareStyle.boxShadow,
        }}
      >
        <Tabs
          value={activeTab}
          onChange={handleTabChange}
          aria-label={t("profile.tabsAriaLabel")}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab
            label={t("profile.tabProfile")}
            id="profile-tab-0"
            aria-controls="profile-tabpanel-0"
          />
          <Tab
            label={t("profile.tabSubscription")}
            id="profile-tab-1"
            aria-controls="profile-tabpanel-1"
          />
        </Tabs>
      </Box>
      {/* Tab Panels */}
      {/* Profile Tab */}
      <TabPanel value={activeTab} index={0}>
        <Grid container spacing={3}>
          {/* Statistics Cards */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Card className="stat-card" elevation={3}>
              <CardContent>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    mb: 2
                  }}>
                  <ArticleOutlined color="primary" sx={{ mr: 1 }} />
                  <Typography variant="h6">{t("overview.totalProjects")}</Typography>
                </Box>
                <Typography variant="h4" color="primary">
                  {user.projectsCount}
                </Typography>
                <Typography variant="body2" sx={{
                  color: "text.secondary"
                }}>
                  {t("overview.projectsCreated")}
                </Typography>
              </CardContent>
              <CardActions>
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<VisibilityOutlined />}
                  onClick={() => navigate(routes.dashboard.projects.base)}
                >
                  {t("profile.viewMyProjects")}
                </Button>
              </CardActions>
            </Card>
          </Grid>

          {/* Profile Information Card */}
          <Grid size={{ xs: 12, md: 8 }}>
            <Card
              elevation={3}
              sx={{
                padding: 3,
                transition: "box-shadow 0.2s",
                "&:hover": {
                  boxShadow: 6,
                },
              }}
            >
              <Typography variant="h5" sx={{ mb: 2 }}>
                {t("profile.profileInformation")}
              </Typography>

              <Grid container spacing={2} sx={{ marginTop: 2 }}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography variant="h6" className="text-underline">
                    {t("profile.fullName")}
                  </Typography>
                  <Typography component="span" sx={{
                    color: "text.secondary"
                  }}>
                    {`${user.name.givenName} ${user.name.familyName}`}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography variant="h6" className="text-underline">
                    {t("profile.email")}
                  </Typography>
                  <Typography
                    component="a"
                    href={`mailto:${user.email}`}
                    sx={{
                      color: "text.secondary"
                    }}
                  >
                    {`${user.email}`}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography variant="h6" className="text-underline">
                    {t("profile.dateJoined")}
                  </Typography>
                  <Typography component="span" sx={{
                    color: "text.secondary"
                  }}>
                    {formatLocalizedDate(user.createdAt, locale, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography variant="h6" className="text-underline">
                    {t("profile.appearance")}
                  </Typography>
                  <Box
                    onClick={handleOnDarkModeSwitchChange}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      cursor: "pointer"
                    }}>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1
                      }}>
                      <WbSunnyOutlined
                        fontSize="small"
                        color="secondary"
                        sx={{ mr: 1 }}
                      />
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {t("profile.themeLight")}
                      </Typography>
                    </Box>

                    <Switch
                      size="medium"
                      value="dark-mode"
                      checked={
                        (user.preferences?.theme || themeMode) === "dark"
                      }
                      onChange={undefined}
                    />

                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1
                      }}>
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {t("profile.themeDark")}
                      </Typography>
                      <ModeNightOutlined
                        fontSize="small"
                        color="secondary"
                        sx={{ mr: 1 }}
                      />
                    </Box>
                  </Box>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography variant="h6" className="text-underline">
                    {t("profile.accountAge")}
                  </Typography>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {t("profile.daysSinceJoined", {
                      count: calculateAccountAge(),
                    })}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, md: 6 }}>
                  <Typography
                    variant="h6"
                    component="p"
                    className="text-underline"
                  >
                    {t("profile.lastLogin")}
                  </Typography>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {user.lastLogin
                      ? t("profile.lastLoginAt", {
                          date: formatLocalizedDate(user.lastLogin, locale, {
                            day: "numeric",
                            month: "short",
                          }),
                          time: formatLocalizedDate(user.lastLogin, locale, {
                            hour: "2-digit",
                            minute: "2-digit",
                          }),
                        })
                      : t("profile.never")}
                  </Typography>
                </Grid>
              </Grid>
            </Card>
          </Grid>

          {showDeleteAccount && (
            <Grid size={{ xs: 12 }}>
              <Card
                elevation={3}
                sx={{
                  padding: 3,
                  border: "1px solid",
                  borderColor: "error.main",
                }}
              >
                <Typography variant="h5" color="error" sx={{ mb: 1 }}>
                  {t("profile.dangerZone")}
                </Typography>
                {isDeleteBlockedByWorkspace ? (
                  <Typography
                    variant="body2"
                    sx={{
                      color: "text.secondary",
                      mb: 2
                    }}>
                    {t("profile.workspaceOwnerDeleteBlocked")}
                  </Typography>
                ) : (
                  <>
                    <Typography
                      variant="body2"
                      sx={{
                        color: "text.secondary",
                        mb: 2
                      }}>
                      {isWorkspaceOwner && workspace
                        ? t("profile.dangerZoneDescriptionWithWorkspace", {
                            name: workspace.name,
                          })
                        : t("profile.dangerZoneDescriptionDefault")}
                    </Typography>
                    <Button
                      variant="outlined"
                      color="error"
                      startIcon={<DeleteOutlined />}
                      onClick={() => setIsDeleteAccountDialogOpen(true)}
                    >
                      {t("profile.deleteAccount")}
                    </Button>
                  </>
                )}
              </Card>
            </Grid>
          )}
        </Grid>
      </TabPanel>
      {/* Subscription Tab */}
      <TabPanel value={activeTab} index={1}>
        <Grid container spacing={3}>
          <SubscriptionSection />
        </Grid>
      </TabPanel>
      <DeleteAccountDialog
        isOpen={isDeleteAccountDialogOpen}
        isDeleting={isDeletingAccount}
        impactItems={[
          workspace
            ? t("profile.impactWorkspaceAndProjects", {
                workspaceName: workspace.name,
                count: user.projectsCount,
              })
            : t("profile.impactProjects", { count: user.projectsCount }),
          t("profile.impactKnowledgeBase"),
          t("profile.impactSubscription"),
        ]}
        warningMessage={
          isWorkspaceOwner
            ? t("profile.ownerDeleteWarning")
            : undefined
        }
        onClose={() => setIsDeleteAccountDialogOpen(false)}
        onConfirm={async (confirmationPhrase) => {
          const deleted = await handleDeleteAccount(confirmationPhrase);
          if (deleted) {
            setIsDeleteAccountDialogOpen(false);
            navigate(localizedPath(routes.features));
          }
        }}
      />
    </Container>
  );
};

export default DashboardProfilePage;
