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

const DashboardCreateProject = () => {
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
          content: "Failed to create project",
          type: ToastTypes.Error,
        });
        return;
      }
      navigate(routes.dashboard.projects.projectById(projectId));
    } catch (error) {
      console.error("Failed to create project:", error as Error);
      Notify({
        content: "Failed to create project",
        type: ToastTypes.Error,
      });
    }
  };

  return (
    <Container sx={{ margin: "0" }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          Create New Project
        </Typography>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          Set up your project, then upload drawings to extract quantities.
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
          {/* Project Name — full width, prominent */}
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label="Project Name"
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
                label="Start Date"
                name="startDate"
                type="date"
                value={
                  project.startDate
                    ? project.startDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleChange}
                InputLabelProps={{ shrink: true }}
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
                label="End Date"
                name="endDate"
                type="date"
                value={
                  project.endDate
                    ? project.endDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleChange}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
            </Box>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <TextField
              label="Description"
              name="description"
              multiline
              maxRows={2}
              value={project.description || ""}
              onChange={handleChange}
              fullWidth
              placeholder="Brief project description (optional)"
            />
          </Grid>
        </Grid>

        {/* Project context section */}
        <Divider sx={{ my: 3 }} />
        <Box sx={{ mb: 2 }}>
          <Typography
            variant="subtitle2"
            gutterBottom
            sx={{
              color: "text.secondary"
            }}
          >
            Project context
          </Typography>
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>
            Helps AI generate accurate quantities and pricing.
          </Typography>
        </Box>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              label="Country"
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
              <InputLabel>Currency</InputLabel>
              <Select
                value={project.settings?.location?.currency ?? ""}
                label="Currency"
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
              <InputLabel>Project type</InputLabel>
              <Select
                value={project.settings?.projectType ?? ""}
                label="Project type"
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

        {/* Actions */}
        <Box sx={{ display: "flex", gap: 2, mt: 4 }}>
          <Button
            type="submit"
            variant="contained"
            color="primary"
          >
            Create Project
          </Button>
          <Button
            variant="text"
            color="inherit"
            onClick={() => navigate(routes.dashboard.projects.base)}
          >
            Cancel
          </Button>
        </Box>
      </Paper>
    </Container>
  );
};

export default DashboardCreateProject;
