import {
  Box,
  Button,
  Container,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import {
  CURRENCIES,
  PROJECT_TYPES,
} from "src/Pages/Dashboard/DashboardProject/features/ProjectSettingsForm";

import { useRef } from "react";
import { routes } from "src/application/routes";
import { useDashboardCreateProjectContext } from "./store/Provider";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

const DashboardCreateProject = () => {
  const { t } = useTranslation("dashboard");
  const { t: tCommon } = useTranslation("common");
  const navigate = useNavigate();
  const startDateInputRef = useRef<HTMLInputElement>(null);
  const endDateInputRef = useRef<HTMLInputElement>(null);
  const {
    store: {
      state: { project },
      setProject,
    },
    manager: { handleCreateProject },
  } = useDashboardCreateProjectContext();

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | { name?: string; value: unknown }
    >,
  ) => {
    const { name, value } = e.target;

    setProject({
      ...project,
      [name as string]: value,
    });
  };

  const updateSettingsLocation = (
    patch: Partial<{ country?: string; currency?: string }>,
  ) => {
    setProject({
      ...project,
      settings: {
        ...project.settings,
        location: {
          ...project.settings?.location,
          ...patch,
        },
      },
    });
  };

  const updateProjectType = (value: string) => {
    setProject({
      ...project,
      settings: {
        ...project.settings,
        projectType: value || undefined,
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const projectId = await handleCreateProject(project);
      if (!projectId) {
        Notify({
          content: t("toasts.createProjectFailed"),
          type: ToastTypes.Error,
        });
        return;
      }
      navigate(routes.dashboard.projects.projectById(projectId));
    } catch (error) {
      console.error("Failed to create project:", error as Error);
      Notify({
        content: t("toasts.createProjectFailed"),
        type: ToastTypes.Error,
      });
    }
  };

  return (
    <Container sx={{ margin: "0" }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          {t("createProject.title")}
        </Typography>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          {t("createProject.subtitle")}
        </Typography>
      </Box>
      <Paper
        component="form"
        onSubmit={handleSubmit}
        sx={{
          p: 3,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label={t("createProject.projectName")}
              name="name"
              value={project.name}
              onChange={handleChange}
              required
              fullWidth
              autoFocus
            />
          </Grid>

          <Grid size={{ xs: 12, sm: 3 }}>
            <Box
              onClick={() => startDateInputRef.current?.showPicker?.()}
              sx={{ cursor: "pointer" }}
            >
              <TextField
                inputRef={startDateInputRef}
                label={t("createProject.startDate")}
                name="startDate"
                type="date"
                value={
                  project.startDate
                    ? project.startDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleChange}
                slotProps={{ inputLabel: { shrink: true } }}
                fullWidth
              />
            </Box>
          </Grid>
          <Grid size={{ xs: 12, sm: 3 }}>
            <Box
              onClick={() => endDateInputRef.current?.showPicker?.()}
              sx={{ cursor: "pointer" }}
            >
              <TextField
                inputRef={endDateInputRef}
                label={t("createProject.endDate")}
                name="endDate"
                type="date"
                value={
                  project.endDate
                    ? project.endDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleChange}
                slotProps={{ inputLabel: { shrink: true } }}
                fullWidth
              />
            </Box>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <TextField
              label={t("createProject.description")}
              name="description"
              multiline
              maxRows={2}
              value={project.description || ""}
              onChange={handleChange}
              fullWidth
              placeholder={t("createProject.descriptionPlaceholder")}
            />
          </Grid>
        </Grid>

        <Divider sx={{ my: 3 }} />
        <Box sx={{ mb: 2 }}>
          <Typography
            variant="subtitle2"
            gutterBottom
            sx={{
              color: "text.secondary"
            }}
          >
            {t("createProject.projectContext")}
          </Typography>
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>
            {t("createProject.projectContextHelp")}
          </Typography>
        </Box>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              label={t("createProject.country")}
              value={project.settings?.location?.country ?? ""}
              onChange={(e) =>
                updateSettingsLocation({
                  country: e.target.value || undefined,
                })
              }
              placeholder="e.g. Egypt"
              fullWidth
              size="small"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t("createProject.currency")}</InputLabel>
              <Select
                value={project.settings?.location?.currency ?? ""}
                label={t("createProject.currency")}
                onChange={(e) =>
                  updateSettingsLocation({
                    currency: e.target.value || undefined,
                  })
                }
              >
                {CURRENCIES.map((o) => (
                  <MenuItem key={o.value || "blank"} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t("createProject.projectType")}</InputLabel>
              <Select
                value={project.settings?.projectType ?? ""}
                label={t("createProject.projectType")}
                onChange={(e) => updateProjectType(e.target.value)}
              >
                {PROJECT_TYPES.map((o) => (
                  <MenuItem key={o.value || "blank"} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
        </Grid>

        <Box sx={{ display: "flex", gap: 2, mt: 4 }}>
          <Button
            type="submit"
            variant="contained"
            color="primary"
          >
            {t("projects.createProject")}
          </Button>
          <Button
            variant="text"
            color="inherit"
            onClick={() => navigate(routes.dashboard.projects.base)}
          >
            {tCommon("cancel")}
          </Button>
        </Box>
      </Paper>
    </Container>
  );
};

export default DashboardCreateProject;
