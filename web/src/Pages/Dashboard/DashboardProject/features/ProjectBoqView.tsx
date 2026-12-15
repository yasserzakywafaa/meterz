import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useCallback, useEffect, useRef, useState } from "react";

import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import { BoqItem } from "src/shared/types/boq";
import { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { BoqTableEditable, QtoHeadline } from "./shared";
import END_POINTS from "src/application/shared/endpoints";
import GetAppIcon from "@mui/icons-material/GetApp";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import SaveIcon from "@mui/icons-material/Save";
import axios from "src/application/shared/axiosConfig";
import { primaryColor } from "src/application/shared/themes";
import { trackEvent } from "src/shared/utils/ga4";
import { useDashboardProjectContext } from "../store/Provider";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

interface ProjectBoqViewProps {
  onDirtyChange?: (dirty: boolean) => void;
  onNavigateToSettings?: () => void;
  /** Show AI descriptions, pricing, financial summary and "Learn from this project". */
  advanced?: boolean;
  /** Takeoff measured in this session (its warnings are shown under the totals). */
  lastResult?: AggregatedBoqResult | null;
  onOpenTakeoff?: () => void;
}

const ProjectBoqView = ({
  onDirtyChange,
  onNavigateToSettings,
  advanced = false,
  lastResult,
  onOpenTakeoff,
}: ProjectBoqViewProps) => {
  const { t } = useTranslation("dashboard");
  const { projectId } = useParams<{ projectId: string }>();
  const {
    store: {
      state: { project },
    },
    manager: { handleSaveProjectBoq, handleRunBoqPricing },
  } = useDashboardProjectContext();

  const [items, setItems] = useState<BoqItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const [financialSummary, setFinancialSummary] = useState<{
    summary: {
      total: number;
      budget: number | null;
      variance: number | null;
      variancePercent: number | null;
      withinBudget: boolean;
    };
    pareto: Array<{
      item_no: string;
      description: string;
      amount: number;
      cumulativeAmount: number;
      cumulativePercent: number;
    }>;
  } | null>(null);
  const [actionsAnchor, setActionsAnchor] = useState<null | HTMLElement>(null);
  const [showApplyAllDialog, setShowApplyAllDialog] = useState(false);
  const [showFillRatesWarning, setShowFillRatesWarning] = useState(false);
  const [learningFromProject, setLearningFromProject] = useState(false);
  const savedItemsRef = useRef<BoqItem[]>([]);

  // Currency from project settings
  const currency = project?.settings?.location?.currency ?? "";

  useEffect(() => {
    if (project?.boq?.items?.length) {
      setItems(project.boq.items);
      savedItemsRef.current = project.boq.items;
    } else {
      setItems([]);
      savedItemsRef.current = [];
    }
  }, [project?.boq?.items]);

  // Track dirty state for unsaved changes warning
  useEffect(() => {
    if (!onDirtyChange) return;
    const isDirty =
      items.length !== savedItemsRef.current.length ||
      JSON.stringify(items) !== JSON.stringify(savedItemsRef.current);
    onDirtyChange(isDirty);
  }, [items, onDirtyChange]);

  useEffect(() => {
    if (!projectId || !items.length) {
      setFinancialSummary(null);
      return;
    }
    axios
      .get<{
        summary: {
          total: number;
          budget: number | null;
          variance: number | null;
          variancePercent: number | null;
          withinBudget: boolean;
        };
        pareto: Array<{
          item_no: string;
          description: string;
          amount: number;
          cumulativeAmount: number;
          cumulativePercent: number;
        }>;
      }>(END_POINTS.DASHBOARD.PROJECTS.FINANCIAL_SUMMARY(projectId))
      .then((res) =>
        setFinancialSummary({
          summary: res.data.summary,
          pareto: res.data.pareto ?? [],
        }),
      )
      .catch(() => setFinancialSummary(null));
  }, [projectId, items.length]);

  const handleSave = useCallback(async () => {
    if (!projectId) return;
    setSaving(true);
    try {
      await handleSaveProjectBoq(projectId, {
        boq: {
          items,
          qtoSummary: project?.boq?.qtoSummary,
          processedAt: project?.boq?.processedAt ?? new Date().toISOString(),
          sourceFiles: project?.boq?.sourceFiles,
        },
        tenderInfo: project?.tenderInfo,
      });
      savedItemsRef.current = items;
      onDirtyChange?.(false);
    } finally {
      setSaving(false);
    }
  }, [
    projectId,
    items,
    project?.boq?.qtoSummary,
    project?.boq?.processedAt,
    project?.boq?.sourceFiles,
    project?.tenderInfo,
    handleSaveProjectBoq,
  ]);

  const downloadExport = useCallback(
    async (format: "xlsx" | "pdf", template?: "default" | "detailed") => {
      if (!projectId) return;
      let url: string;
      let filename: string;
      if (format === "xlsx") {
        url = END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_XLSX(projectId);
        if (template === "detailed") {
          url += "?template=detailed";
          filename = `boq-tender-pack-${projectId}.xlsx`;
        } else {
          filename = `boq-${projectId}.xlsx`;
        }
      } else {
        url = END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_PDF(projectId);
        filename = `boq-${projectId}.pdf`;
      }
      try {
        const { data } = await axios.get(url, { responseType: "blob" });
        const blob = new Blob([data]);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
        trackEvent("boq_export", {
          format,
          template: template ?? "default",
          source: "project_boq_view",
        });
      } catch (e) {
        console.error("Export failed:", e);
      }
    },
    [projectId],
  );

  const handleGenerateDescriptions = useCallback(async () => {
    if (!projectId || !items.length) return;
    setSuggesting(true);
    try {
      const { data } = await axios.post<{
        suggestions: { item_no: string; suggestedDescription: string }[];
      }>(END_POINTS.DASHBOARD.PROJECTS.SUGGEST_BOQ_DESCRIPTIONS(projectId));
      const map: Record<string, string> = {};
      (data.suggestions ?? []).forEach((s) => {
        map[s.item_no] = s.suggestedDescription;
      });
      setSuggestions(map);
      trackEvent("boq_suggest_descriptions", {
        source: "project_boq_view",
        suggestions_count: data.suggestions?.length ?? 0,
      });
      Notify({ content: t("toasts.boqDescriptionsGenerated"), type: ToastTypes.Success });
    } catch (e) {
      console.error("Suggest descriptions failed:", e);
      Notify({
        content:
          axios.isAxiosError(e) && e.response?.data?.message
            ? String(e.response.data.message)
            : t("toasts.boqDescriptionsFailed"),
        type: ToastTypes.Error,
      });
    } finally {
      setSuggesting(false);
    }
  }, [projectId, items.length]);

  const acceptSuggestion = useCallback((itemNo: string, text: string) => {
    setItems((prev) =>
      prev.map((i) => (i.item_no === itemNo ? { ...i, description: text } : i)),
    );
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[itemNo];
      return next;
    });
  }, []);

  const applyAllSuggestions = useCallback(() => {
    setItems((prev) =>
      prev.map((i) => {
        const suggested = suggestions[i.item_no];
        if (suggested) {
          return { ...i, description: suggested };
        }
        return i;
      }),
    );
    setSuggestions({});
  }, [suggestions]);

  const executeFillRates = useCallback(async () => {
    if (!projectId) return;
    setPricing(true);
    try {
      await handleRunBoqPricing(projectId);
      trackEvent("boq_fill_rates", {
        source: "project_boq_view",
        items_count: items.length,
      });
    } finally {
      setPricing(false);
    }
  }, [projectId, handleRunBoqPricing, items.length]);

  const handleFillRates = useCallback(async () => {
    if (!projectId) return;
    const hasResources = (project?.resources?.length ?? 0) > 0;
    if (!hasResources) {
      setShowFillRatesWarning(true);
      return;
    }
    await executeFillRates();
  }, [projectId, project?.resources, executeFillRates]);

  const handleLearnFromProject = useCallback(async () => {
    if (!projectId) return;
    setLearningFromProject(true);
    try {
      const { data } = await axios.post(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.LEARN_FROM_PROJECT(projectId),
        {},
        { withCredentials: true },
      );
      Notify({
        content: t("toasts.boqLearned", {
          count: data.results?.entriesCreated ?? 0,
        }),
        type: ToastTypes.Success,
      });
      trackEvent("kb_learn_from_project", {
        source: "project_boq_view",
        entries_created: data.results?.entriesCreated ?? 0,
      });
    } catch (e) {
      console.error("Learn from project failed:", e);
      Notify({
        content:
          axios.isAxiosError(e) && e.response?.data?.message
            ? String(e.response.data.message)
            : t("toasts.boqLearnFailed"),
        type: ToastTypes.Error,
      });
    } finally {
      setLearningFromProject(false);
    }
  }, [projectId]);

  const hasSuggestions = Object.keys(suggestions).length > 0;

  return (
    <Box>
      <QtoHeadline
        summary={project?.boq?.qtoSummary}
        lastResult={lastResult}
        onOpenTakeoff={onOpenTakeoff}
      />
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          mb: 3,
          flexWrap: "wrap",
          gap: 2,
          p: 2,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 2,
            width: "100%",
          }}
        >
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <Typography variant="h6" color="primary" sx={{
              fontWeight: 600
            }}>
              {t("boq.title")}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                maxWidth: "70%",
              }}
            >
              {t("boq.subtitle")}
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
            {/* AI actions and pricing: Advanced only */}
            {advanced && (<>
            <Tooltip title={t("boq.generateDescriptionsTooltip")}>
              <span>
                <Button
                  variant="outlined"
                  size="medium"
                  startIcon={<AutoFixHighIcon />}
                  onClick={handleGenerateDescriptions}
                  disabled={suggesting || items.length === 0}
                >
                  {suggesting ? t("boq.generating") : t("boq.generateDescriptions")}
                </Button>
              </span>
            </Tooltip>
            <Tooltip title={t("boq.fillRatesTooltip")}>
              <span>
                <Button
                  variant="outlined"
                  size="medium"
                  color="success"
                  startIcon={<AttachMoneyIcon />}
                  onClick={handleFillRates}
                  disabled={pricing || items.length === 0}
                >
                  {pricing ? t("boq.filling") : t("boq.fillRates")}
                </Button>
              </span>
            </Tooltip>
            </>)}

            <Tooltip title={t("boq.exportTooltip")}>
              <span>
                <Button
                  variant={advanced ? "outlined" : "contained"}
                  size="medium"
                  startIcon={advanced ? undefined : <GetAppIcon />}
                  onClick={(e) => setActionsAnchor(e.currentTarget)}
                  endIcon={<MoreVertIcon />}
                  disabled={items.length === 0}
                >
                  {t("boq.export")}
                </Button>
              </span>
            </Tooltip>
            <Menu
              anchorEl={actionsAnchor}
              open={Boolean(actionsAnchor)}
              onClose={() => setActionsAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
              transformOrigin={{ vertical: "top", horizontal: "left" }}
            >
              <MenuItem
                disabled={items.length === 0}
                onClick={() => {
                  setActionsAnchor(null);
                  downloadExport("xlsx");
                }}
              >
                <ListItemIcon sx={{ color: "primary.main" }}>
                  <GetAppIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={t("boq.exportExcel")} />
              </MenuItem>
              <MenuItem
                disabled={items.length === 0}
                onClick={() => {
                  setActionsAnchor(null);
                  downloadExport("xlsx", "detailed");
                }}
              >
                <ListItemIcon sx={{ color: "primary.main" }}>
                  <GetAppIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={t("boq.exportTenderPack")} />
              </MenuItem>
              <MenuItem
                disabled={items.length === 0}
                onClick={() => {
                  setActionsAnchor(null);
                  downloadExport("pdf");
                }}
              >
                <ListItemIcon sx={{ color: "error.main" }}>
                  <PictureAsPdfIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={t("boq.exportPdf")} />
              </MenuItem>
              {advanced && (
              <MenuItem
                disabled={items.length === 0 || learningFromProject}
                onClick={() => {
                  setActionsAnchor(null);
                  handleLearnFromProject();
                }}
              >
                <ListItemIcon sx={{ color: "primary.main" }}>
                  <MenuBookIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText
                  primary={
                    learningFromProject
                      ? t("boq.learning")
                      : t("boq.learnFromProject")
                  }
                  secondary={t("boq.learnFromProjectSecondary")}
                />
              </MenuItem>
              )}
            </Menu>

            {/* Save button */}
            <Tooltip title={t("boq.saveTooltip")}>
              <span>
                <Button
                  variant="contained"
                  size="medium"
                  startIcon={<SaveIcon />}
                  onClick={handleSave}
                  disabled={saving}
                  sx={{ minWidth: 100 }}
                >
                  {saving ? t("boq.saving") : t("boq.save")}
                </Button>
              </span>
            </Tooltip>
          </Box>
          {advanced && (project?.resources?.length ?? 0) === 0 && (
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              {t("boq.resourcesTip")}
            </Typography>
          )}
        </Box>

        <BoqTableEditable items={items} onItemsChange={setItems} currency={currency} />
      </Box>
      {/* Financial summary — only shown when BOQ has items */}
      {advanced && items.length > 0 && (
        <Paper
          sx={{
            p: 2,
            mb: 3,
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
          }}
        >
          <Typography
            variant="subtitle1"
            color="primary"
            gutterBottom
            sx={{
              fontWeight: 600
            }}
          >
            {t("boq.financialSummary")}
          </Typography>
          {!financialSummary ? (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("boq.loadingFinancialSummary")}
            </Typography>
          ) : (
            <>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, mb: 2 }}>
                <Box>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {t("boq.total")}{currency && ` (${currency})`}
                  </Typography>
                  <Typography variant="h6">
                    {financialSummary.summary.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Typography>
                  {items.length > 0 && financialSummary.summary.total === 0 && (
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        display: "block",
                        mt: 0.5
                      }}>
                      {t("boq.fillRatesHint")}
                    </Typography>
                  )}
                </Box>
                {financialSummary.summary.budget != null && (
                  <>
                    <Box>
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {t("boq.budget")}{currency && ` (${currency})`}
                      </Typography>
                      <Typography variant="h6">
                        {financialSummary.summary.budget.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {t("boq.variance")}
                      </Typography>
                      <Typography
                        variant="h6"
                        color={
                          financialSummary.summary.withinBudget
                            ? "success.main"
                            : "error.main"
                        }
                      >
                        {financialSummary.summary.variance != null &&
                          `${financialSummary.summary.variance >= 0 ? "+" : ""}${financialSummary.summary.variance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        {financialSummary.summary.variancePercent != null &&
                          ` (${financialSummary.summary.variancePercent >= 0 ? "+" : ""}${financialSummary.summary.variancePercent.toFixed(1)}%)`}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography
                        variant="body2"
                        color={
                          financialSummary.summary.withinBudget
                            ? "success.main"
                            : "error.main"
                        }
                        sx={{
                          fontWeight: 600
                        }}
                      >
                        {financialSummary.summary.withinBudget
                          ? t("boq.withinBudget")
                          : t("boq.overBudget")}
                      </Typography>
                    </Box>
                  </>
                )}
              </Box>
              {financialSummary.pareto.length > 0 && (
                <>
                  <Typography
                    variant="subtitle2"
                    gutterBottom
                    sx={{
                      color: "text.secondary"
                    }}
                  >
                    {t("boq.paretoTitle")}
                  </Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>{t("boq.paretoColumns.item")}</TableCell>
                          <TableCell>{t("boq.paretoColumns.description")}</TableCell>
                          <TableCell align="right">{t("boq.paretoColumns.amount")}{currency && ` (${currency})`}</TableCell>
                          <TableCell align="right">{t("boq.paretoColumns.cumulativePercent")}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {financialSummary.pareto.map((p) => (
                          <TableRow key={p.item_no}>
                            <TableCell>{p.item_no}</TableCell>
                            <TableCell sx={{ maxWidth: 200 }}>
                              {p.description}
                            </TableCell>
                            <TableCell align="right">
                              {p.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell align="right">
                              {p.cumulativePercent.toFixed(1)}%
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </>
              )}
            </>
          )}

        </Paper>
      )}
      {hasSuggestions && (
        <Paper
          sx={{
            p: 2,
            mb: 3,
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
          }}
        >
          <Typography
            variant="subtitle1"
            color="primary"
            gutterBottom
            sx={{
              fontWeight: 600
            }}
          >
            {t("boq.reviewSuggestions")}
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow
                  sx={{
                    bgcolor: primaryColor,
                    "& th": { color: "white", fontWeight: 600 },
                  }}
                >
                  <TableCell>{t("boq.suggestionColumns.item")}</TableCell>
                  <TableCell>{t("boq.suggestionColumns.current")}</TableCell>
                  <TableCell>{t("boq.suggestionColumns.suggested")}</TableCell>
                  <TableCell width={120}>{t("boq.suggestionColumns.action")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items
                  .filter((i) => suggestions[i.item_no])
                  .map((i) => (
                    <TableRow key={i.item_no} hover>
                      <TableCell>{i.item_no}</TableCell>
                      <TableCell sx={{ maxWidth: 200 }}>
                        {i.description}
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          multiline
                          maxRows={2}
                          value={suggestions[i.item_no]}
                          onChange={(e) =>
                            setSuggestions((prev) => ({
                              ...prev,
                              [i.item_no]: e.target.value,
                            }))
                          }
                          sx={{ minWidth: 220 }}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          size="small"
                          onClick={() =>
                            acceptSuggestion(i.item_no, suggestions[i.item_no])
                          }
                        >
                          {t("boq.accept")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Button
            variant="contained"
            size="small"
            sx={{ mt: 1.5 }}
            onClick={() => setShowApplyAllDialog(true)}
          >
            {t("boq.applyAll")}
          </Button>
        </Paper>
      )}
      <Dialog open={showApplyAllDialog} onClose={() => setShowApplyAllDialog(false)}>
        <DialogTitle>{t("boq.applyAllDialogTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t("boq.applyAllDialogBody", { count: Object.keys(suggestions).length })}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowApplyAllDialog(false)}>{t("boq.cancel")}</Button>
          <Button
            variant="contained"
            onClick={() => {
              applyAllSuggestions();
              setShowApplyAllDialog(false);
            }}
          >
            {t("boq.applyAll")}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={showFillRatesWarning}
        onClose={() => setShowFillRatesWarning(false)}
      >
        <DialogTitle>{t("boq.noResourcesTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t("boq.noResourcesBody1")}
          </DialogContentText>
          <DialogContentText sx={{ mt: 1 }}>
            {t("boq.noResourcesBody2")}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowFillRatesWarning(false)}>{t("boq.cancel")}</Button>
          {onNavigateToSettings && (
            <Button
              variant="outlined"
              onClick={() => {
                setShowFillRatesWarning(false);
                onNavigateToSettings();
              }}
            >
              {t("boq.goToSettings")}
            </Button>
          )}
          <Button
            variant="contained"
            onClick={() => {
              setShowFillRatesWarning(false);
              executeFillRates();
            }}
          >
            {t("boq.fillRatesAnyway")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ProjectBoqView;
