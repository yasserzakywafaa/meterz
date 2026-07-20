import { useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Divider,
  TextField,
  Typography,
} from "@mui/material";
import { Add, GroupAdd } from "@mui/icons-material";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import Page from "src/components/shared/Page/Page";
import END_POINTS from "src/application/shared/endpoints";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useTranslation } from "react-i18next";

const WorkspaceOnboarding = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();
  const {
    manager: { handleInitialAuthentication },
  } = useApplicationContext();

  const [createName, setCreateName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!createName.trim()) return;
    setLoading(true);
    try {
      await axios.post(
        END_POINTS.WORKSPACE.CREATE,
        { name: createName.trim() },
        { withCredentials: true },
      );
      Notify({ content: t("onboarding.toasts.created"), type: ToastTypes.Success });
      await handleInitialAuthentication();
      navigate(routes.dashboard.projects.base, { replace: true });
    } catch (error: any) {
      const msg =
        error.response?.data?.message || t("onboarding.toasts.createFailed");
      Notify({ content: msg, type: ToastTypes.Error });
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    setLoading(true);
    try {
      await axios.post(
        END_POINTS.WORKSPACE.JOIN,
        { joinCode: joinCode.trim().toUpperCase() },
        { withCredentials: true },
      );
      Notify({ content: t("onboarding.toasts.joined"), type: ToastTypes.Success });
      await handleInitialAuthentication();
      navigate(routes.dashboard.projects.base, { replace: true });
    } catch (error: any) {
      const msg =
        error.response?.data?.message || t("onboarding.toasts.invalidJoinCode");
      Notify({ content: msg, type: ToastTypes.Error });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page title={t("onboarding.pageTitle")}>
      <Container
        maxWidth="sm"
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "80vh",
          gap: 3,
        }}
      >
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          {t("onboarding.welcome")}
        </Typography>
        <Typography
          variant="body1"
          sx={{
            color: "text.secondary",
            textAlign: "center",
          }}
        >
          {t("onboarding.subtitle")}
        </Typography>

        <Card variant="outlined" sx={{ width: "100%", mt: 2 }}>
          <CardContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Add color="primary" />
              <Typography variant="h6">{t("onboarding.createTitle")}</Typography>
            </Box>
            <TextField
              label={t("onboarding.workspaceName")}
              placeholder={t("onboarding.workspaceNamePlaceholder")}
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              size="small"
              fullWidth
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
            <Button
              variant="contained"
              onClick={handleCreate}
              disabled={loading || !createName.trim()}
            >
              {t("onboarding.createButton")}
            </Button>
          </CardContent>
        </Card>

        <Divider sx={{ width: "100%" }}>{t("onboarding.or")}</Divider>

        <Card variant="outlined" sx={{ width: "100%" }}>
          <CardContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <GroupAdd color="primary" />
              <Typography variant="h6">{t("onboarding.joinTitle")}</Typography>
            </Box>
            <TextField
              label={t("onboarding.joinCode")}
              placeholder={t("onboarding.joinCodePlaceholder")}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              size="small"
              fullWidth
              inputProps={{ maxLength: 8, style: { letterSpacing: "0.15em" } }}
              onKeyDown={(e) => e.key === "Enter" && handleJoin()}
            />
            <Button
              variant="outlined"
              onClick={handleJoin}
              disabled={loading || !joinCode.trim()}
            >
              {t("onboarding.joinButton")}
            </Button>
          </CardContent>
        </Card>
      </Container>
    </Page>
  );
};

export default WorkspaceOnboarding;
