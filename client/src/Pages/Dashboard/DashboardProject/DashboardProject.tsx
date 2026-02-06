import {
  Box,
  Button,
  Container,
  Grid,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  BulkUploadContextProvider,
  BulkUploadFeature,
} from "./features/BulkUpload";
import { useEffect, useRef, useState } from "react";

import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import ProjectBoqView from "./features/ProjectBoqView";
import ProjectSettingsForm from "./features/ProjectSettingsForm";
import SaveIcon from "@mui/icons-material/Save";
import { ProjectSettingsEmbedded } from "src/shared/types/project";
import { Resource } from "src/shared/types/resource";
import ProjectResourcesForm from "./features/ProjectResourcesForm";
import { primaryColor } from "src/application/shared/themes";
import { useDashboardProjectContext } from "./store/Provider";
import { useParams } from "react-router-dom";

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel = ({ children, value, index }: TabPanelProps) => (
  <Box
    role="tabpanel"
    hidden={value !== index}
    id={`qto-tabpanel-${index}`}
    aria-labelledby={`qto-tab-${index}`}
    sx={{ pt: 3, animation: "fadeIn 0.25s ease-out" }}
  >
    {value === index && children}
  </Box>
);

const DashboardProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [tabValue, setTabValue] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [localSettings, setLocalSettings] = useState<ProjectSettingsEmbedded | undefined>(
    undefined,
  );
  const [localResources, setLocalResources] = useState<Resource[]>([]);
  const [isSavingResources, setIsSavingResources] = useState(false);
  const startDateInputRef = useRef<HTMLInputElement>(null);
  const endDateInputRef = useRef<HTMLInputElement>(null);

  const {
    store: {
      state: { project },
      setProject,
    },
    manager: { setUp, handleUpdateProject },
  } = useDashboardProjectContext();

  useEffect(() => {
    if (projectId) {
      setUp(projectId);
    }
  }, [projectId]);

  useEffect(() => {
    setLocalSettings(project?.settings);
  }, [project?.settings]);

  useEffect(() => {
    setLocalResources(project?.resources ?? []);
  }, [project?.resources]);

  const handleSaveSettings = async () => {
    if (!projectId) return;
    setIsSavingSettings(true);
    try {
      await handleUpdateProject(projectId, { settings: localSettings });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveResources = async () => {
    if (!projectId) return;
    setIsSavingResources(true);
    try {
      await handleUpdateProject(projectId, { resources: localResources });
    } finally {
      setIsSavingResources(false);
    }
  };

  const handleFieldChange = (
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

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setIsSaving(true);
    try {
      await handleUpdateProject(projectId, {
        name: project.name,
        description: project.description,
        startDate: project.startDate,
        endDate: project.endDate,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  return (
    <Container maxWidth="xl" sx={{ margin: 0 }}>
      <Paper
        component="form"
        onSubmit={handleSaveProject}
        sx={{
          p: 2.5,
          mb: 3,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Typography
          variant="h6"
          fontWeight={600}
          color="primary"
          gutterBottom
          sx={{ mb: 2 }}
        >
          Project details
        </Typography>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              disabled={isSaving}
              label="Project Name"
              name="name"
              value={project.name}
              onChange={handleFieldChange}
              required
              fullWidth
              size="small"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 3 }}>
            <Box
              onClick={() => startDateInputRef.current?.showPicker?.()}
              sx={{ cursor: isSaving ? "default" : "pointer" }}
            >
              <TextField
                inputRef={startDateInputRef}
                disabled={isSaving}
                label="Start Date"
                name="startDate"
                type="date"
                value={
                  project.startDate
                    ? project.startDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleFieldChange}
                InputLabelProps={{ shrink: true }}
                fullWidth
                size="small"
              />
            </Box>
          </Grid>
          <Grid size={{ xs: 12, sm: 3 }}>
            <Box
              onClick={() => endDateInputRef.current?.showPicker?.()}
              sx={{ cursor: isSaving ? "default" : "pointer" }}
            >
              <TextField
                inputRef={endDateInputRef}
                disabled={isSaving}
                label="End Date"
                name="endDate"
                type="date"
                value={
                  project.endDate
                    ? project.endDate.substring(0, 10)
                    : new Date().toISOString().substring(0, 10)
                }
                onChange={handleFieldChange}
                InputLabelProps={{ shrink: true }}
                fullWidth
                size="small"
              />
            </Box>
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField
              disabled={isSaving}
              label="Description"
              name="description"
              multiline
              rows={3}
              value={project.description}
              onChange={handleFieldChange}
              fullWidth
              size="small"
            />
          </Grid>
          <Grid
            size={{ xs: 12 }}
            sx={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Button
              type="submit"
              variant="contained"
              startIcon={<SaveIcon />}
              loading={isSaving}
              loadingIndicator="Saving..."
            >
              Save project
            </Button>
            {isSaving && <LoaderSpinner position="relative" />}
          </Grid>
        </Grid>
      </Paper>

      <Box
        sx={{
          borderBottom: 1,
          borderColor: "divider",
          "& .MuiTabs-indicator": {
            height: 3,
            backgroundColor: primaryColor,
          },
          "& .MuiTab-root": {
            textTransform: "none",
            fontWeight: 600,
            fontSize: "0.95rem",
          },
        }}
      >
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="QTO upload mode"
        >
          <Tab
            label="Quantity Takeoff"
            id="qto-tab-0"
            aria-controls="qto-tabpanel-0"
          />
          <Tab label="BOQ" id="qto-tab-1" aria-controls="qto-tabpanel-1" />
          <Tab label="Settings" id="qto-tab-2" aria-controls="qto-tabpanel-2" />
        </Tabs>
      </Box>

      <TabPanel value={tabValue} index={0}>
        <BulkUploadContextProvider>
          <BulkUploadFeature projectId={projectId ?? undefined} />
        </BulkUploadContextProvider>
      </TabPanel>

      <TabPanel value={tabValue} index={1}>
        <ProjectBoqView />
      </TabPanel>

      <TabPanel value={tabValue} index={2}>
        <ProjectSettingsForm
          settings={localSettings}
          onChange={setLocalSettings}
          onSave={handleSaveSettings}
          saving={isSavingSettings}
        />
        <ProjectResourcesForm
          resources={localResources}
          onChange={setLocalResources}
          onSave={handleSaveResources}
          saving={isSavingResources}
        />
      </TabPanel>
    </Container>
  );
};

export default DashboardProject;
