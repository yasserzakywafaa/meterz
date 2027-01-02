import { PUBLIC_API_URL } from "src/application/shared/endpoints";
import { usePrivateImage } from "src/shared/hooks/usePrivateImage";
import {
  Avatar,
  Box,
  Chip,
  Container,
  Grid,
  IconButton,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { ActionButton, DecodeText } from "@yasserzakywafaa/client-core/web/motion";
import { ContentCopy, Delete, PhotoCamera, Refresh } from "@mui/icons-material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useEffect, useRef, useState } from "react";

import CreateOrJoin from "./features/CreateOrJoin";
import KnowledgeBaseContent from "./features/KnowledgeBase/KnowledgeBaseContent";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import ProjectResourcesForm from "src/Pages/Dashboard/DashboardProject/features/ProjectResourcesForm";
import { Resource } from "src/shared/types/resource";
import { useApplicationContext } from "src/application/store/Provider";
import { useDashboardWorkspaceContext } from "./store/Provider";
import { useTranslation } from "react-i18next";

/** As on the server. */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MB = 2;

const DashboardWorkspace = () => {
  const { t } = useTranslation("dashboard");
  const {
    store: { state },
    manager,
  } = useDashboardWorkspaceContext();
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  const { workspace, members, isFetching } = state;
  const isOwner = workspace?.ownerId === auth.user?._id;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editName, setEditName] = useState("");
  const [localResources, setLocalResources] = useState<Resource[]>([]);

  const workspaceId = auth.user?.workspaceId;
  useEffect(() => {
    manager.setUp();
  }, [workspaceId]);

  useEffect(() => {
    if (workspace?.name) {
      setEditName(workspace.name);
    }
  }, [workspace?.name]);

  useEffect(() => {
    setLocalResources(workspace?.resources ?? []);
  }, [workspace?.resources]);

  const logo = usePrivateImage(workspace?.logo ? `${PUBLIC_API_URL}${workspace.logo}` : undefined);

  const handleSaveName = async () => {
    const name = editName.trim();
    return !!name && manager.handleUpdateWorkspace({ name });
  };

  const handleSaveResources = () =>
    manager.handleUpdateWorkspaceResources(localResources);

  const handleCopyCode = () => {
    if (workspace?.joinCode) {
      navigator.clipboard.writeText(workspace.joinCode);
      Notify({ content: t("toasts.joinCodeCopied"), type: ToastTypes.Success });
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type) || file.size > LOGO_MB * 1024 * 1024) {
      Notify({ content: t("toasts.logoRefused", { mb: LOGO_MB }), type: ToastTypes.Error });
      return;
    }
    manager.handleUploadLogo(file);
  };

  if (!workspaceId) return <CreateOrJoin />;

  if (isFetching || !workspace) {
    return <LoaderSpinner />;
  }

  return (
    <Container
      maxWidth="xl"
      sx={{ display: "flex", flexDirection: "column", gap: 3, mx: 0 }}
    >
      {/* Workspace Info */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          {t("workspace.title")}
        </Typography>

        <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
          <Box sx={{ position: "relative" }}>
            <Avatar
              src={logo}
              alt=""
              sx={{
                width: 64,
                height: 64,
                fontSize: 28,
                border: "1px solid",
                borderRadius: 1,
                borderColor: "divider",
              }}
            >
              {workspace.name.charAt(0).toUpperCase()}
            </Avatar>
            {isOwner && (
              <>
                <IconButton
                  size="small"
                  color="primary"
                  sx={{
                    position: "absolute",
                    bottom: -4,
                    right: -4,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                  }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <PhotoCamera fontSize="small" />
                </IconButton>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  hidden
                  onChange={handleLogoChange}
                />
              </>
            )}
          </Box>

          <Box sx={{ flex: 1 }}>
            <TextField
              label={t("workspace.name")}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              size="small"
              fullWidth
              disabled={!isOwner}
            />
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
                mt: 1
              }}>
              <Typography variant="caption" sx={{
                color: "text.secondary"
              }}>
                {t("workspace.workspaceSlug")}
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 600,
                  fontFamily: "monospace"
                }}>
                {workspace.slug}
              </Typography>
            </Box>
          </Box>
        </Box>

        {isOwner && (
          <ActionButton
            variant="contained"
            size="small"
            sx={{ float: "right" }}
            onClick={handleSaveName}
            disabled={!editName.trim() || editName === workspace.name}
          >
            {t("workspace.save")}
          </ActionButton>
        )}
      </Paper>
      {/* Join Code */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          {t("workspace.joinCode")}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 2,
          }}
        >
          {t("workspace.joinCodeDescription")}
        </Typography>

        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Typography
            variant="h5"
            sx={{
              fontFamily: "monospace",
              fontWeight: 600,
              letterSpacing: 3
            }}>
            <DecodeText text={workspace.joinCode} />
          </Typography>
          <Tooltip title={t("workspace.copyCode")}>
            <IconButton onClick={handleCopyCode} size="small">
              <ContentCopy fontSize="small" color="primary" />
            </IconButton>
          </Tooltip>
          {isOwner && (
            <Tooltip title={t("workspace.regenerateCode")}>
              <IconButton
                onClick={manager.handleRegenerateJoinCode}
                size="small"
                color="primary"
              >
                <Refresh fontSize="small" color="primary" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Paper>
      {/* Members */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          {t("workspace.members", { count: members.length })}
        </Typography>

        <Grid container spacing={2}>
          {members.map((member) => {
            const memberIsOwner = member._id === workspace.ownerId;
            const isSelf = member._id === auth.user?._id;
            return (
              <Grid size={{ xs: 12 }} key={member._id}>
                <Paper
                  variant="outlined"
                  sx={{
                    p: 2,
                    display: "flex",
                    flexDirection: "column",
                    gap: 1.5,
                    height: "100%",
                  }}
                >
                  {/* Header: avatar + name + role + remove */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.5,
                    }}
                  >
                    <Avatar src={member.picture} sx={{ width: 40, height: 40 }}>
                      {member.name?.givenName?.charAt(0)}
                    </Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" noWrap sx={{
                        fontWeight: 600
                      }}>
                        {member.name?.givenName} {member.name?.familyName}
                      </Typography>
                      <Typography
                        variant="caption"
                        noWrap
                        component="div"
                        sx={{
                          color: "text.secondary"
                        }}
                      >
                        {member.email}
                      </Typography>
                    </Box>
                    {isOwner && !memberIsOwner && !isSelf && (
                      <Tooltip title={t("workspace.removeMember")}>
                        <IconButton
                          size="small"
                          color="default"
                          onClick={(e) => manager.handleRemoveMember(member._id, e.currentTarget)}
                        >
                          <Delete fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>

                  {/* Footer: role chip + joined date */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Chip
                      label={memberIsOwner ? t("workspace.owner") : t("workspace.member")}
                      size="small"
                      color={memberIsOwner ? "primary" : "default"}
                      variant="outlined"
                    />
                    <Typography variant="caption" sx={{
                      color: "text.secondary"
                    }}>
                      {member.workspaceJoinedAt
                        ? t("workspace.joined", {
                            date: new Date(member.workspaceJoinedAt).toLocaleDateString(),
                          })
                        : "—"}
                    </Typography>
                  </Box>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      </Paper>
      {/* Resource Library */}
      <Box>
        <Typography variant="h6" gutterBottom>
          {t("workspace.resourceLibraryTitle")}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("workspace.resourceLibraryDescription")}
        </Typography>
        <ProjectResourcesForm
          resources={localResources}
          onChange={setLocalResources}
          onSave={handleSaveResources}
        />
      </Box>
      {/* Knowledge Base */}
      <KnowledgeBaseContent />
    </Container>
  );
};

export default DashboardWorkspace;
