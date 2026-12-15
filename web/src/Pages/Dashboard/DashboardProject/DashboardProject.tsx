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
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Step,
  StepLabel,
  Stepper,
  Switch,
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

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import EditIcon from "@mui/icons-material/Edit";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import ProjectBoqView from "./features/ProjectBoqView";
import ProjectResourcesForm from "./features/ProjectResourcesForm";
import ProjectSettingsForm from "./features/ProjectSettingsForm";
import { Resource } from "src/shared/types/resource";
import { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import SaveIcon from "@mui/icons-material/Save";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { primaryColor } from "src/application/shared/themes";
import { useDashboardProjectContext } from "./store/Provider";
import { useParams } from "react-router-dom";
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

// Simple mode (default): Upload → Make BOQ → Export. Advanced shows Settings,
// Resources, AI descriptions, pricing and the financial advisor.
const ADVANCED_KEY = "meterz.project.advanced";
const readAdvanced = (): boolean => {
  try {
    return window.localStorage.getItem(ADVANCED_KEY) === "1";
  } catch {
    return false;
  }
};

const DashboardProject = () => {
  const { t } = useTranslation("dashboard");
  const { t: tCommon } = useTranslation("common");
  const { projectId } = useParams<{ projectId: string }>();
  const [tabValue, setTabValue] = useState(TAB_QTO);
  const [advanced, setAdvancedState] = useState(readAdvanced);
  const [lastQtoResult, setLastQtoResult] = useState<AggregatedBoqResult | null>(null);
  const [initialTabSet, setInitialTabSet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [localSettings, setLocalSettings] = useState<
    ProjectSettingsEmbedded | undefined
  >(undefined);
  const [localTenderInfo, setLocalTenderInfo] =
    useState<Project["tenderInfo"]>(undefined);
  const [localResources, setLocalResources] = useState<Resource[]>([]);
  const [isSavingResources, setIsSavingResources] = useState(false);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [pendingTab, setPendingTab] = useState<number | null>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const boqDirtyRef = useRef(false);
  const startDateInputRef = useRef<HTMLInputElement>(null);
  const endDateInputRef = useRef<HTMLInputElement>(null);

  const {
    store: {
      state: { project },
      setProject,
    },
    manager: { setUp, handleGetProjectsById, handleUpdateProject },
  } = useDashboardProjectContext();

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
  const handleBoqSavedFromQto = useCallback(
    async (result?: AggregatedBoqResult) => {
      if (!projectId) return;
      if (result) setLastQtoResult(result);
      await handleGetProjectsById(projectId);
      setTabValue(TAB_BOQ);
    },
    [projectId, handleGetProjectsById],
  );

  const setAdvanced = (on: boolean) => {
    setAdvancedState(on);
    try {
      window.localStorage.setItem(ADVANCED_KEY, on ? "1" : "0");
    } catch {
      /* private mode: keep it for this visit only */
    }
    if (!on && tabValue === TAB_SETTINGS) setTabValue(TAB_QTO);
  };

  // Track BOQ dirty state
  const setBoqDirty = useCallback((dirty: boolean) => {
    boqDirtyRef.current = dirty;
  }, []);

  const handleSaveSettings = async () => {
    if (!projectId) return;
    setIsSavingSettings(true);
    try {
      await handleUpdateProject(projectId, {
        settings: localSettings,
        tenderInfo: localTenderInfo,
      });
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
    <Container maxWidth="xl" sx={{ margin: 0 }}>
      {/* Compact Project Header (collapsible) */}
      <Paper
        component="form"
        onSubmit={handleSaveProject}
        sx={{
          p: headerExpanded ? 2.5 : 1.5,
          mb: 2,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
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
                alignItems: "center",
                gap: 1.5,
                minWidth: 0,
              }}
            >
              <Typography variant="h6" color="primary" noWrap sx={{
                fontWeight: 600
              }}>
                {project.name || t("project.untitledProject")}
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
              <Typography variant="h6" color="primary" sx={{
                fontWeight: 600
              }}>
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
                <Button
                  type="submit"
                  variant="contained"
                  startIcon={<SaveIcon />}
                  loading={isSaving}
                  loadingIndicator={t("project.saving")}
                >
                  {t("project.saveProject")}
                </Button>
                {isSaving && <LoaderSpinner position="relative" />}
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
            borderRadius: 2,
            border: "1px solid",
            borderColor: primaryColor,
            background: `linear-gradient(135deg, rgba(214, 152, 6, 0.08) 0%, rgba(214, 152, 6, 0.03) 100%)`,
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
        <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          variant="scrollable"
          aria-label={t("project.workflowTabsAria")}
          sx={{ flex: "1 1 auto", minWidth: 0 }}
        >
          {advanced && (
          <Tab
            value={TAB_SETTINGS}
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
          )}
          <Tab
            value={TAB_QTO}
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
            value={TAB_BOQ}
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
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={advanced}
              onChange={(e) => setAdvanced(e.target.checked)}
            />
          }
          label={t("project.advancedMode")}
          sx={{ mr: 0, color: "text.secondary" }}
        />
        </Box>
      </Box>
      {/* Tab 0: Settings */}
      <TabPanel value={tabValue} index={TAB_SETTINGS}>
        <ProjectSettingsForm
          settings={localSettings}
          onChange={setLocalSettings}
          tenderInfo={localTenderInfo}
          onTenderInfoChange={setLocalTenderInfo}
          onSave={handleSaveSettings}
          saving={isSavingSettings}
        />
        <Box sx={{ mt: 3 }}>
          <ProjectResourcesForm
            resources={localResources}
            onChange={setLocalResources}
            onSave={handleSaveResources}
            saving={isSavingResources}
            projectId={projectId}
          />
        </Box>
      </TabPanel>
      {/* Tab 1: Quantity Takeoff */}
      <TabPanel value={tabValue} index={TAB_QTO}>
        <BulkUploadContextProvider>
          <BulkUploadFeature
            projectId={projectId ?? undefined}
            onBoqSaved={handleBoqSavedFromQto}
          />
        </BulkUploadContextProvider>
      </TabPanel>
      {/* Tab 2: BOQ */}
      <TabPanel value={tabValue} index={TAB_BOQ}>
        <ProjectBoqView
          onDirtyChange={setBoqDirty}
          onNavigateToSettings={() => {
            setAdvanced(true);
            setTabValue(TAB_SETTINGS);
          }}
          advanced={advanced}
          lastResult={lastQtoResult}
          onOpenTakeoff={() => setTabValue(TAB_QTO)}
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
