import {
  Box,
  Button,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
  Step,
  StepLabel,
  Stepper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  BulkUploadContextProvider,
  BulkUploadFeature,
} from "./features/BulkUpload";
import { Project, ProjectSettingsEmbedded } from "src/shared/types/project";
import { useCallback, useEffect, useRef, useState } from "react";

import { ActionButton, useMorph } from "@yasserzakywafaa/client-core/web/motion";
import type { MorphLinkState } from "@yasserzakywafaa/client-core/web/motion/grid";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import EditIcon from "@mui/icons-material/Edit";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ProjectBoqView from "./features/ProjectBoqView";
import ProjectResourcesForm from "./features/ProjectResourcesForm";
import ProjectSettingsForm from "./features/ProjectSettingsForm";
import { Resource } from "src/shared/types/resource";
import { projectTakeoffConnection } from "./projectTakeoffConnection";
import { useApplicationContext } from "src/application/store/Provider";
import { hasAdminRights } from "src/shared/utils/getUserRoles";
import SaveIcon from "@mui/icons-material/Save";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { getDashboardProjectInitialState } from "./store/state";
import { routes } from "src/application/routes";
import { useDashboardProjectContext } from "./store/Provider";
import { useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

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

// Tab indices after reorder: Settings=0, QTO=1, BOQ=2
const TAB_SETTINGS = 0;
const TAB_QTO = 1;
const TAB_BOQ = 2;

const emptyProject = getDashboardProjectInitialState().project;

const DashboardProject = () => {
  const { t } = useTranslation("dashboard");
  const { t: tCommon } = useTranslation("common");
  const { store: application } = useApplicationContext();
  const { projectId } = useParams<{ projectId: string }>();
  const morph = useMorph(routes.dashboard.projects.projectById(projectId ?? ""));
  const linkState = useLocation().state as MorphLinkState | null;
  const [tabValue, setTabValue] = useState(TAB_SETTINGS);
  const [initialTabSet, setInitialTabSet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [localSettings, setLocalSettings] = useState<
    ProjectSettingsEmbedded | undefined
  >(undefined);
  const [localTenderInfo, setLocalTenderInfo] =
    useState<Project["tenderInfo"]>(undefined);
  const [localResources, setLocalResources] = useState<Resource[]>([]);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [pendingTab, setPendingTab] = useState<number | null>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const boqDirtyRef = useRef(false);
  const startDateInputRef = useRef<HTMLInputElement>(null);
  const endDateInputRef = useRef<HTMLInputElement>(null);

  const {
    store: {
      state: { project: storedProject },
      setProject,
    },
    manager: { setUp, handleGetProjectsById, handleUpdateProject },
  } = useDashboardProjectContext();
  // On the first render the store may still hold the previous project.
  const project = storedProject._id === projectId ? storedProject : emptyProject;

  useEffect(() => {
    if (projectId) {
      setUp(projectId);
    }
  }, [projectId]);

  // Smart default tab based on project state
  useEffect(() => {
    if (initialTabSet || !project?._id) return;
    const hasBoqItems = !!project.boq?.items?.length;

    if (hasBoqItems) {
      setTabValue(TAB_BOQ);
    } else {
      // New projects (with or without currency) start on QTO
      setTabValue(TAB_QTO);
    }
    setInitialTabSet(true);
  }, [project?._id, initialTabSet]);

  useEffect(() => {
    setLocalSettings(project?.settings);
  }, [project?.settings]);

  useEffect(() => {
    setLocalTenderInfo(project?.tenderInfo);
  }, [project?.tenderInfo]);

  useEffect(() => {
    setLocalResources(project?.resources ?? []);
  }, [project?.resources]);

  // Callback for BulkUpload to refresh project + navigate to BOQ tab
  const handleBoqSavedFromQto = useCallback(async () => {
    if (!projectId) return;
    await handleGetProjectsById(projectId);
    setTabValue(TAB_BOQ);
  }, [projectId, handleGetProjectsById]);

  // Track BOQ dirty state
  const setBoqDirty = useCallback((dirty: boolean) => {
    boqDirtyRef.current = dirty;
  }, []);

  const handleSaveSettings = async () => {
    if (!projectId) return false;
    return handleUpdateProject(projectId, {
      settings: localSettings,
      tenderInfo: localTenderInfo,
    });
  };

  const handleSaveResources = async () => {
    if (!projectId) return false;
    return handleUpdateProject(projectId, { resources: localResources });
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

  const handleSaveProject = async (e: React.MouseEvent<HTMLButtonElement>) => {
    // The browser points out what is missing.
    if (!e.currentTarget.form?.checkValidity()) return false;
    e.preventDefault();
    if (!projectId) return false;
    setIsSaving(true);
    try {
      return await handleUpdateProject(projectId, {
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
    if (boqDirtyRef.current && tabValue === TAB_BOQ && newValue !== TAB_BOQ) {
      setPendingTab(newValue);
      setShowUnsavedDialog(true);
      return;
    }
    setTabValue(newValue);
  };

  const handleDiscardAndSwitch = () => {
    boqDirtyRef.current = false;
    setShowUnsavedDialog(false);
    if (pendingTab != null) {
      setTabValue(pendingTab);
      setPendingTab(null);
    }
  };

  const handleCancelSwitch = () => {
    setShowUnsavedDialog(false);
    setPendingTab(null);
  };

  // Derived state for tab badges
  const hasSettings = !!project?.settings?.location?.currency;
  const settingsComplete = hasSettings;
  const qtoComplete = !!project?.boq?.sourceFiles?.length;
  const boqItemCount = project?.boq?.items?.length ?? 0;
  const showOnboarding = project?._id && boqItemCount === 0;

  return (
    <Container maxWidth="xl" sx={{ margin: 0 }} style={morph("card")}>
      {/* Compact Project Header (collapsible) */}
      <Paper
        component="form"
        sx={{
          p: headerExpanded ? 2.5 : 0,
          bgcolor: headerExpanded ? "background.paper" : "transparent",
          mb: 2,
          border: headerExpanded ? 1 : 0,
          borderColor: "divider",
        }}
      >
        {!headerExpanded ? (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
            }}
          >
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "baseline",
                columnGap: 2,
                minWidth: 0,
              }}
            >
              <Typography variant="h4" component="h1" sx={{ overflowWrap: "anywhere" }} style={morph("title")}>
                {/* Until the project is loaded: the name the list passed along. */}
                {(project._id ? project.name : linkState?.name) || t("project.untitledProject")}
              </Typography>
              {(project.startDate || project.endDate) && (
                <Typography variant="body2" noWrap sx={{
                  color: "text.secondary"
                }}>
                  {project.startDate?.substring(0, 10) ?? "—"}
                  {` ${t("project.dateRangeTo")} `}
                  {project.endDate?.substring(0, 10) ?? "—"}
                </Typography>
              )}
            </Box>
            <IconButton
              size="small"
              color="primary"
              onClick={() => setHeaderExpanded(true)}
              aria-label={t("project.editProjectDetailsAria")}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          </Box>
        ) : (
          <>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                mb: 2,
              }}
            >
              <Typography variant="h6" component="h1">
                {t("project.projectDetails")}
              </Typography>
              <IconButton
                size="small"
                color="primary"
                onClick={() => setHeaderExpanded(false)}
                aria-label={t("project.collapseProjectDetailsAria")}
              >
                <ExpandMoreIcon
                  fontSize="small"
                  color="primary"
                  sx={{ transform: "rotate(180deg)" }}
                />
              </IconButton>
            </Box>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  disabled={isSaving}
                  label={t("createProject.projectName")}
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
                    label={t("createProject.startDate")}
                    name="startDate"
                    type="date"
                    value={
                      project.startDate
                        ? project.startDate.substring(0, 10)
                        : new Date().toISOString().substring(0, 10)
                    }
                    onChange={handleFieldChange}
                    slotProps={{ inputLabel: { shrink: true } }}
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
                    label={t("createProject.endDate")}
                    name="endDate"
                    type="date"
                    value={
                      project.endDate
                        ? project.endDate.substring(0, 10)
                        : new Date().toISOString().substring(0, 10)
                    }
                    onChange={handleFieldChange}
                    slotProps={{ inputLabel: { shrink: true } }}
                    fullWidth
                    size="small"
                  />
                </Box>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  disabled={isSaving}
                  label={t("createProject.description")}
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
                <ActionButton type="submit" variant="contained" startIcon={<SaveIcon />} onClick={handleSaveProject}>
                  {t("project.saveProject")}
                </ActionButton>
              </Grid>
            </Grid>
          </>
        )}
      </Paper>
      {/* Onboarding Banner — shown until BOQ has items */}
      {showOnboarding && (
        <Paper
          sx={{
            p: 2.5,
            mb: 2,
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Typography variant="subtitle1" gutterBottom sx={{
            fontWeight: 600
          }}>
            {t("project.onboardingTitle")}
          </Typography>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mb: 2
            }}>
            {t("project.onboardingSubtitle")}
          </Typography>
          <Stepper
            activeStep={!qtoComplete ? 0 : boqItemCount === 0 ? 1 : 2}
            alternativeLabel
            sx={{ mb: 2 }}
          >
            <Step>
              <StepLabel>{t("project.stepUploadDrawings")}</StepLabel>
            </Step>
            <Step>
              <StepLabel>{t("project.stepReviewPriceBoq")}</StepLabel>
            </Step>
            <Step>
              <StepLabel>{t("project.stepExport")}</StepLabel>
            </Step>
          </Stepper>
          <Button
            variant="contained"
            size="small"
            onClick={() => setTabValue(TAB_QTO)}
          >
            {t("project.uploadDrawings")}
          </Button>
        </Paper>
      )}
      {/* Tabs: Settings → Quantity Takeoff → BOQ */}
      <Box
        sx={{
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons={false}
          aria-label={t("project.workflowTabsAria")}
        >
          <Tab
            label={
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                {t("project.tabSettings")}
                {settingsComplete ? (
                  <CheckCircleIcon
                    sx={{ fontSize: 16, color: "success.main" }}
                  />
                ) : project?._id ? (
                  <WarningAmberIcon
                    sx={{ fontSize: 16, color: "warning.main" }}
                  />
                ) : null}
              </Box>
            }
            id="qto-tab-0"
            aria-controls="qto-tabpanel-0"
          />
          <Tab
            label={
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                {t("project.tabQuantityTakeoff")}
                {qtoComplete && (
                  <CheckCircleIcon
                    sx={{ fontSize: 16, color: "success.main" }}
                  />
                )}
              </Box>
            }
            id="qto-tab-1"
            aria-controls="qto-tabpanel-1"
          />
          <Tab
            label={
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                {t("project.tabBoq")}
                {boqItemCount > 0 && (
                  <Chip
                    label={boqItemCount}
                    size="small"
                    sx={{ height: 20, fontSize: "0.75rem", minWidth: 28 }}
                  />
                )}
              </Box>
            }
            id="qto-tab-2"
            aria-controls="qto-tabpanel-2"
          />
        </Tabs>
      </Box>
      {/* Tab 0: Settings */}
      <TabPanel value={tabValue} index={TAB_SETTINGS}>
        <ProjectSettingsForm
          settings={localSettings}
          onChange={setLocalSettings}
          tenderInfo={localTenderInfo}
          onTenderInfoChange={setLocalTenderInfo}
          onSave={handleSaveSettings}
        />
        <Box sx={{ mt: 3 }}>
          <ProjectResourcesForm
            resources={localResources}
            onChange={setLocalResources}
            onSave={handleSaveResources}
            projectId={projectId}
          />
        </Box>
      </TabPanel>
      {/* Tab 1: Quantity Takeoff */}
      <TabPanel value={tabValue} index={TAB_QTO}>
        <BulkUploadContextProvider connection={projectTakeoffConnection(projectId ?? "", project, handleBoqSavedFromQto, hasAdminRights(application.state.auth.user))}>
          <BulkUploadFeature />
        </BulkUploadContextProvider>
      </TabPanel>
      {/* Tab 2: BOQ */}
      <TabPanel value={tabValue} index={TAB_BOQ}>
        <ProjectBoqView
          onDirtyChange={setBoqDirty}
          onNavigateToSettings={() => setTabValue(TAB_SETTINGS)}
        />
      </TabPanel>
      {/* Unsaved Changes Dialog */}
      <Dialog open={showUnsavedDialog} onClose={handleCancelSwitch}>
        <DialogTitle>{t("project.unsavedChangesTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t("project.unsavedChangesMessage")}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelSwitch}>{tCommon("cancel")}</Button>
          <Button onClick={handleDiscardAndSwitch} color="error">
            {t("project.discardChanges")}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default DashboardProject;
