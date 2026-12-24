import { ActionButton, useMorph } from "@yasserzakywafaa/client-core/web/motion";
import { Box, CircularProgress, Grid, Typography } from "@mui/material";
import { useLocation, useParams } from "react-router-dom";

import IsPaidUserToggle from "./features/IsPaidUserToggle";
import ProjectCountInput from "./features/ProjectCountInput";
import ProjectsCard from "./features/ProjectsCard";
import RoleSelector from "./features/RoleSelector";
import SubscriptionDetailsCard from "./features/SubscriptionDetailsCard";
import UserInfoCard from "./features/UserInfoCard";
import { useDashboardUserContext } from "./store/Provider";
import type { MorphLinkState } from "@yasserzakywafaa/client-core/web/motion/grid";
import { getUserFullName } from "src/shared/utils/getUserDisplayName";
import { routes } from "src/application/routes";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const DashboardUser = () => {
  const { t } = useTranslation("dashboard");
  const { userId } = useParams<{ userId: string }>();
  const morph = useMorph(routes.dashboard.user.userById(userId ?? ""));
  const linkState = useLocation().state as MorphLinkState | null;
  /** The id whose answer has arrived, found or not. */
  const [answeredId, setAnsweredId] = useState<string>();
  const {
    store: {
      state: {
        user,
        role,
        isPaidUser,
        projectsCount,
        subscriptionType,
        maxProjectsAllowed,
        paymentStatus,
        apiAccessAllowed,
      },
      setRole,
      setIsPaidUser,
      setProjectsCount,
      setSubscriptionType,
      setMaxProjectsAllowed,
      setPaymentStatus,
      setApiAccessAllowed,
    },
    manager: { setUp, handleUpdateUserProfile, hasChanges },
  } = useDashboardUserContext();

  useEffect(() => {
    if (userId) {
      setUp(userId).then(() => setAnsweredId(userId));
    }
  }, [userId]);

  /** Until the user is loaded: the name the list passed along. */
  const renderTitle = (name?: string) => (
    <Typography
      variant="h4"
      component="h1"
      gutterBottom
      sx={{ width: "fit-content" }}
      style={morph("title")}
    >
      {name || t("admin.user.title")}
    </Typography>
  );

  // The store may still hold the previous user on the first render.
  if (answeredId !== userId && user?._id !== userId) {
    return (
      <Box sx={{ marginY: 3 }} style={morph("card")}>
        {renderTitle(linkState?.name)}
        <Box
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            minHeight: "400px",
          }}
        >
          <CircularProgress />
        </Box>
      </Box>
    );
  }

  if (!user) {
    return (
      <Box>
        <Typography variant="h4" component="h1" gutterBottom>
          {t("admin.user.notFoundTitle")}
        </Typography>
        <Typography variant="body1" sx={{
          color: "text.secondary"
        }}>
          {t("admin.user.notFoundDescription")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ marginY: 3 }} style={morph("card")}>
      {renderTitle(getUserFullName(user, ""))}
      <Typography
        variant="body1"
        sx={{
          color: "text.secondary",
          mb: 3
        }}>
        {t("admin.user.subtitle")}
      </Typography>
      <Grid container spacing={3}>
        <Grid container size={{ xs: 12, sm: 12, md: 12 }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <UserInfoCard user={user} />
          </Grid>

          <Grid size={{ xs: 12, sm: 6 }}>
            <ProjectsCard projectsCount={projectsCount} userId={user._id} />
          </Grid>
        </Grid>

        <Grid container size={{ xs: 12, sm: 12, md: 12 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <RoleSelector user={user} value={role} onChange={setRole} />
          </Grid>

          <Grid size={{ xs: 12, sm: 4 }}>
            <ProjectCountInput
              user={user}
              value={projectsCount}
              onChange={setProjectsCount}
            />
          </Grid>

          <Grid size={{ xs: 12, sm: 4 }}>
            <IsPaidUserToggle
              user={user}
              value={isPaidUser}
              onChange={setIsPaidUser}
            />
          </Grid>
        </Grid>

        <Grid size={{ xs: 12 }}>
          <SubscriptionDetailsCard
            user={user}
            subscriptionType={subscriptionType}
            maxProjectsAllowed={maxProjectsAllowed}
            paymentStatus={paymentStatus}
            apiAccessAllowed={apiAccessAllowed}
            onSubscriptionTypeChange={setSubscriptionType}
            onMaxProjectsAllowedChange={setMaxProjectsAllowed}
            onPaymentStatusChange={setPaymentStatus}
            onApiAccessAllowedChange={setApiAccessAllowed}
          />
        </Grid>

        <Grid size={{ xs: 12 }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "flex-end",
              my: 2
            }}>
            <ActionButton
              variant="contained"
              color="primary"
              size="large"
              onClick={handleUpdateUserProfile}
              disabled={!hasChanges()}
            >
              {t("admin.user.updateProfile")}
            </ActionButton>
          </Box>
        </Grid>
      </Grid>
    </Box>
  );
};

export default DashboardUser;
