import {
  Box,
  Button,
  Container,
  Grid,
  TextField,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log("Form Data Submitted:", project);
    try {
      const projectId = await handleCreateProject(project);
      if (!projectId) {
        console.error("Project ID is required");
        Notify({
          content: "Failed to create project",
          type: ToastTypes.Error,
        });
        return;
      }
      navigate(routes.dashboard.projects.projectById(projectId));
    } catch (error) {
      console.error("❌ Failed to create project:", error as Error);
      Notify({
        content: "Failed to create project",
        type: ToastTypes.Error,
      });
    }
  };

  return (
    <Container sx={{ margin: "0" }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          Create New Project
        </Typography>
      </Box>

      <Box component="form" onSubmit={handleSubmit} sx={{ mt: 3 }}>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label="Project Name"
              name="name"
              value={project.name}
              onChange={handleChange}
              required
              fullWidth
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

          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label="Description"
              name="description"
              multiline
              rows={4}
              value={project.description || ""}
              onChange={handleChange}
              fullWidth
            />
          </Grid>
        </Grid>

        <Button
          type="submit"
          variant="contained"
          color="primary"
          sx={{ mt: 4 }}
        >
          Create Project
        </Button>
      </Box>
    </Container>
  );
};

export default DashboardCreateProject;
