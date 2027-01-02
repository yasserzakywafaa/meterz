import { Box, Button, Checkbox, Container, Divider, FormControlLabel, Paper, TextField, Typography } from "@mui/material";
import axios from "axios";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import END_POINTS from "src/application/shared/endpoints";
import { useApplicationContext } from "src/application/store/Provider";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";

/** The workspace page of a person without a workspace: optional, so it offers one and asks for nothing. */
const CreateOrJoin = () => {
  const { t } = useTranslation("page");
  const {
    manager: { handleInitialAuthentication },
  } = useApplicationContext();
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState<"created" | "joined" | null>(null);
  const [ownProjects, setOwnProjects] = useState(0);
  const [moveProjects, setMoveProjects] = useState(true);

  useEffect(() => {
    axios.get<{ personal: number }>(END_POINTS.DASHBOARD.OVERVIEW.GET_PROJECTS_COUNT, { withCredentials: true }).then(
      ({ data }) => setOwnProjects(data.personal),
      () => {},
    );
  }, []);

  const send = (done: "created" | "joined", url: string, body: object, failed: string) => async (event: FormEvent) => {
    event.preventDefault();
    setBusy(done);
    try {
      await axios.post(url, body, { withCredentials: true });
      Notify({ content: t(`onboarding.toasts.${done}`), type: ToastTypes.Success });
      await handleInitialAuthentication();
    } catch {
      Notify({ content: t(failed), type: ToastTypes.Error });
    } finally {
      setBusy(null);
    }
  };
  const create = send("created", END_POINTS.WORKSPACE.CREATE, { name: name.trim(), moveProjects: ownProjects > 0 && moveProjects }, "onboarding.toasts.createFailed");
  const join = send("joined", END_POINTS.WORKSPACE.JOIN, { joinCode: joinCode.trim() }, "onboarding.toasts.invalidJoinCode");
  const card = { p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 } as const;

  return (
    <Container maxWidth="sm" sx={{ mx: 0 }}>
      <Typography variant="h4" component="h1">
        {t("onboarding.welcome")}
      </Typography>
      <Typography color="textSecondary" sx={{ mt: 1, mb: 3 }}>
        {t("onboarding.subtitle")}
      </Typography>

      <Paper variant="outlined" component="form" onSubmit={create} sx={card}>
        <Box>
          <Typography variant="h6" component="h2">
            {t("onboarding.createTitle")}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {t("onboarding.createHint")}
          </Typography>
        </Box>
        <TextField
          label={t("onboarding.workspaceName")}
          placeholder={t("onboarding.workspaceNamePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          size="small"
          fullWidth
          slotProps={{ htmlInput: { maxLength: 120 } }}
        />
        {ownProjects > 0 && (
          <Box>
            <FormControlLabel
              control={<Checkbox checked={moveProjects} onChange={(e) => setMoveProjects(e.target.checked)} />}
              sx={{ marginLeft: 0, marginRight: 0, marginInlineStart: "-11px" }}
              label={t("onboarding.moveProjects", { count: ownProjects })}
            />
            <Typography variant="body2" color="textSecondary">
              {t("onboarding.moveHint")}
            </Typography>
          </Box>
        )}
        <Button type="submit" variant="contained" loading={busy === "created"} disabled={!!busy || !name.trim()}>
          {t("onboarding.createButton")}
        </Button>
      </Paper>

      <Divider sx={{ my: 3 }}>{t("onboarding.or")}</Divider>

      <Paper variant="outlined" component="form" onSubmit={join} sx={card}>
        <Box>
          <Typography variant="h6" component="h2">
            {t("onboarding.joinTitle")}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {t("onboarding.joinHint")}
          </Typography>
        </Box>
        <TextField
          label={t("onboarding.joinCode")}
          placeholder={t("onboarding.joinCodePlaceholder")}
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          size="small"
          fullWidth
          slotProps={{ htmlInput: { maxLength: 8, dir: "ltr", style: { letterSpacing: "0.15em", textAlign: "start" } } }}
        />
        <Button type="submit" variant="outlined" loading={busy === "joined"} disabled={!!busy || !joinCode.trim()}>
          {t("onboarding.joinButton")}
        </Button>
      </Paper>
    </Container>
  );
};

export default CreateOrJoin;
