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
import type { BoqItem, BoqPrices } from "src/shared/types/boq";
import { BoqPriceSummary, BoqTableEditable } from "./shared";
import type { PricedBoq } from "./shared/boqPrices";
import { keepPriceCountry, readPriceCountry } from "src/shared/utils/priceCountry";
import END_POINTS from "src/application/shared/endpoints";
import GetAppIcon from "@mui/icons-material/GetApp";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SaveIcon from "@mui/icons-material/Save";
import { saveFile } from "src/shared/utils/saveFile";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import axios from "src/application/shared/axiosConfig";
import { trackEvent } from "src/shared/utils/ga4";
import { useDashboardProjectContext } from "../store/Provider";
import { useParams } from "react-router-dom";
import { useApplicationContext } from "src/application/store/Provider";
import { useTranslation } from "react-i18next";

interface ProjectBoqViewProps {
  onDirtyChange?: (dirty: boolean) => void;
}

const ProjectBoqView = ({ onDirtyChange }: ProjectBoqViewProps) => {
  const { t } = useTranslation("dashboard");
  const { projectId } = useParams<{ projectId: string }>();
  const {
    store: {
      state: { project },
    },
    manager: { handleSaveProjectBoq, handleRunBoqPricing },
  } = useDashboardProjectContext();

  const [items, setItems] = useState<BoqItem[]>([]);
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
      unpriced: number;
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
  const [learningFromProject, setLearningFromProject] = useState(false);
  const savedItemsRef = useRef<BoqItem[]>([]);
  /** as loaded or saved, with the market prices put in by the page: those are no change of the user's */
  const unchangedRef = useRef<BoqItem[]>([]);
  const [prices, setPrices] = useState<BoqPrices | undefined>();
  const [priceState, setPriceState] = useState<{ status: "loading" | "ready" | "failed"; otherCurrency?: string; countries?: string[] }>({ status: "ready" });

  const ownCurrency = project?.boq?.currency ?? project?.settings?.location?.currency;
  const currency = prices?.currency ?? ownCurrency ?? "";
  const ownWorkspace = useApplicationContext().store.state.auth.user?.workspaceId;
  /** the knowledge base is the workspace's, so it learns from its projects only */
  const inOwnWorkspace = !!ownWorkspace && project?.workspaceId === ownWorkspace;

  /** Puts the market prices of a country into the lines that have no rate of their own. */
  const priceItems = useCallback(
    async (lines: BoqItem[], country: string) => {
      setPriceState((p) => ({ ...p, status: "loading", otherCurrency: undefined }));
      try {
        const { data } = await axios.post<PricedBoq>(END_POINTS.DASHBOARD.QTO.PRICE_BOQ, { items: lines, country, ownCurrency });
        if (data.prices) setPrices(data.prices);
        setPriceState({ status: "ready", otherCurrency: data.otherCurrency, countries: data.countries });
        return data.items;
      } catch (error) {
        console.error("Market prices:", error);
        setPriceState((p) => ({ ...p, status: "failed" }));
        return null;
      }
    },
    [ownCurrency],
  );

  useEffect(() => {
    const saved = project?.boq?.items ?? [];
    setItems(saved);
    savedItemsRef.current = saved;
    unchangedRef.current = saved;
    setPrices(project?.boq?.prices);
    if (!saved.length || project?.boq?.prices) return;
    let here = true;
    void priceItems(saved, project?.settings?.location?.country || readPriceCountry()).then((priced) => {
      if (!here || !priced) return;
      // unless a row was changed meanwhile
      setItems((now) => (now === saved ? priced : now));
      unchangedRef.current = priced;
    });
    return () => {
      here = false;
    };
  }, [project?.boq?.items]);

  const changeCountry = async (country: string) => {
    keepPriceCountry(country);
    const priced = await priceItems(items, country);
    if (priced) setItems(priced);
  };

  // Track dirty state for unsaved changes warning
  useEffect(() => {
    if (!onDirtyChange) return;
    onDirtyChange(JSON.stringify(items) !== JSON.stringify(unchangedRef.current));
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
          unpriced: number;
        };
        pareto: Array<{
          item_no: string;
          description: string;
          amount: number;
          cumulativeAmount: number;
          cumulativePercent: number;
        }>;
      }>(END_POINTS.DASHBOARD.PROJECTS.FINANCIAL_SUMMARY(projectId), { params: { country: prices?.country } })
      .then((res) =>
        setFinancialSummary({
          summary: res.data.summary,
          pareto: res.data.pareto ?? [],
        }),
      )
      .catch(() => setFinancialSummary(null));
  }, [projectId, items.length, project?.boq, prices?.country]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!projectId) return false;
    const saved = await handleSaveProjectBoq(projectId, {
      // all that came with the takeoff stays: what is missing, how certain the steel is, the corrections
      boq: { ...project?.boq, items, processedAt: project?.boq?.processedAt ?? new Date().toISOString(), ...(prices ? { prices, currency: prices.currency } : {}) },
      tenderInfo: project?.tenderInfo,
    });
    if (!saved) return false;
    savedItemsRef.current = items;
    unchangedRef.current = items;
    onDirtyChange?.(false);
    return true;
  }, [
    projectId,
    items,
    prices,
    project?.boq,
    project?.tenderInfo,
    handleSaveProjectBoq,
  ]);

  /** The server suggests and prices what is saved: rows moved or edited since then would get another row's answer. */
  const saveIfChanged = useCallback(
    async () => JSON.stringify(items) === JSON.stringify(savedItemsRef.current) || handleSave(),
    [items, handleSave],
  );

  const handleItemsChange = useCallback((next: BoqItem[], renumbered?: Map<string, string>) => {
    setItems(next);
    if (!renumbered) return;
    // Suggestions are kept by item number: they move with their row.
    setSuggestions((prev) =>
      Object.fromEntries(
        Object.entries(prev).flatMap(([itemNo, text]) => {
          const number = renumbered.get(itemNo);
          return number ? [[number, text]] : [];
        }),
      ),
    );
  }, []);

  const downloadExport = useCallback(
    async (format: "xlsx" | "pdf", template?: "default" | "detailed") => {
      if (!projectId) return;
      const tender = template === "detailed";
      const url = format === "pdf" ? END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_PDF(projectId) : END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_XLSX(projectId);
      try {
        // The server makes the file from the saved BOQ, so changes on the page are saved first
        if (!(await saveIfChanged())) return;
        const { data } = await axios.get<Blob>(tender ? `${url}?template=detailed` : url, { responseType: "blob" });
        saveFile(data, `boq-${tender ? "tender-pack-" : ""}${projectId}.${format}`);
        trackEvent("boq_export", {
          format,
          template: template ?? "default",
          source: "project_boq_view",
        });
      } catch (e) {
        console.error("Export failed:", e);
        Notify({ content: t("toasts.boqExportFailed"), type: ToastTypes.Error });
      }
    },
    [projectId, saveIfChanged, Notify, t],
  );

  const handleGenerateDescriptions = useCallback(async () => {
    if (!projectId || !items.length) return;
    setSuggesting(true);
    try {
      if (!(await saveIfChanged())) return;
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
  }, [projectId, items.length, saveIfChanged]);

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
      if (!(await saveIfChanged())) return;
      await handleRunBoqPricing(projectId);
      trackEvent("boq_fill_rates", {
        source: "project_boq_view",
        items_count: items.length,
      });
    } finally {
      setPricing(false);
    }
  }, [projectId, handleRunBoqPricing, items.length, saveIfChanged]);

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
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          mb: 3,
          flexWrap: "wrap",
          gap: 2,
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
            <Typography variant="h5" component="h2">
              {t("boq.title")}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                maxWidth: "68ch",
              }}
            >
              {t(items.length ? "boq.subtitle" : "boq.subtitleEmpty")}
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
            {(["pdf", "xlsx"] as const).map((format) => (
              <ActionButton key={format} variant="contained" size="medium" startIcon={<GetAppIcon />} onClick={() => downloadExport(format)} disabled={items.length === 0}>
                {t(format === "pdf" ? "boq.exportPdf" : "boq.exportExcel")}
              </ActionButton>
            ))}
            <Tooltip title={t("boq.saveTooltip")}>
              <span>
                <ActionButton
                  variant="outlined"
                  size="medium"
                  startIcon={<SaveIcon />}
                  onClick={handleSave}
                  sx={{ minWidth: 100 }}
                >
                  {t("boq.save")}
                </ActionButton>
              </span>
            </Tooltip>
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
                  startIcon={<AttachMoneyIcon />}
                  onClick={executeFillRates}
                  disabled={pricing || items.length === 0}
                >
                  {pricing ? t("boq.filling") : t("boq.fillRates")}
                </Button>
              </span>
            </Tooltip>
            <Button
              variant="outlined"
              size="medium"
              onClick={(e) => setActionsAnchor(e.currentTarget)}
              endIcon={<ExpandMoreIcon />}
              disabled={items.length === 0}
            >
              {t("boq.more")}
            </Button>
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
                  downloadExport("xlsx", "detailed");
                }}
              >
                <ListItemIcon>
                  <GetAppIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={t("boq.exportTenderPack")} />
              </MenuItem>
              {inOwnWorkspace && (
                <MenuItem
                  disabled={items.length === 0 || learningFromProject}
                  onClick={() => {
                    setActionsAnchor(null);
                    handleLearnFromProject();
                  }}
                >
                  <ListItemIcon>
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

          </Box>
        </Box>

        {hasSuggestions && (
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              }}
          >
            <Typography
              variant="subtitle1"
              component="h3"
              gutterBottom
              sx={{ fontWeight: 600 }}
            >
              {t("boq.reviewSuggestions")}
            </Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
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
        {items.length > 0 && (
          <BoqPriceSummary items={items} prices={prices} {...priceState} country={project?.settings?.location?.country || readPriceCountry()} onCountry={changeCountry}>
            {prices && (
              <Button onClick={() => changeCountry(prices.country)} disabled={priceState.status === "loading"}>
                {t("boq.prices.update")}
              </Button>
            )}
          </BoqPriceSummary>
        )}
        <BoqTableEditable items={items} onItemsChange={handleItemsChange} currency={currency} />
      </Box>
      {/* Financial summary — only shown when BOQ has items */}
      {items.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            p: 2,
          }}
        >
          <Typography
            variant="subtitle1"
            component="h3"
            gutterBottom
            sx={{ fontWeight: 600 }}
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
                    {financialSummary.summary.total.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Typography>
                  {financialSummary.summary.total > 0 && financialSummary.summary.unpriced > 0 && (
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("boq.prices.partialShort", { n: financialSummary.summary.unpriced })}
                    </Typography>
                  )}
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
                        {financialSummary.summary.budget.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
                        color={!financialSummary.summary.withinBudget ? "error" : financialSummary.summary.unpriced > 0 ? "textPrimary" : "success"}
                      >
                        {financialSummary.summary.variance != null &&
                          `${financialSummary.summary.variance >= 0 ? "+" : ""}${financialSummary.summary.variance.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        {financialSummary.summary.variancePercent != null &&
                          ` (${financialSummary.summary.variancePercent >= 0 ? "+" : ""}${financialSummary.summary.variancePercent.toFixed(1)}%)`}
                      </Typography>
                    </Box>
                    {/* a partial total below the budget says nothing about the budget */}
                    {!(financialSummary.summary.withinBudget && financialSummary.summary.unpriced > 0) && <Box>
                      <Typography
                        variant="body2"
                        color={financialSummary.summary.withinBudget ? "success" : "error"}
                        sx={{
                          fontWeight: 600
                        }}
                      >
                        {financialSummary.summary.withinBudget
                          ? t("boq.withinBudget")
                          : t("boq.overBudget")}
                      </Typography>
                    </Box>}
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
                              {p.amount.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
    </Box>
  );
};

export default ProjectBoqView;
