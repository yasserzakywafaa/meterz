import {
  Box,
  Button,
  Collapse,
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
import { useCallback, useEffect, useState } from "react";

import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import { BoqItem } from "src/shared/types/boq";
import { BoqTableEditable } from "./shared";
import END_POINTS from "src/application/shared/endpoints";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import GetAppIcon from "@mui/icons-material/GetApp";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import SaveIcon from "@mui/icons-material/Save";
import axios from "src/application/shared/axiosConfig";
import { primaryColor } from "src/application/shared/themes";
import { useDashboardProjectContext } from "../store/Provider";
import { useParams } from "react-router-dom";

const ProjectBoqView = () => {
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
  const [valueSuggestions, setValueSuggestions] = useState<
    Array<{ suggestion: string; estimatedSaving?: string }>
  >([]);
  const [valueOpen, setValueOpen] = useState(false);
  const [loadingValue, setLoadingValue] = useState(false);
  const [actionsAnchor, setActionsAnchor] = useState<null | HTMLElement>(null);

  useEffect(() => {
    if (project?.boq?.items?.length) {
      setItems(project.boq.items);
    } else {
      setItems([]);
    }
  }, [project?.boq?.items]);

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

  const handleGetValueSuggestions = useCallback(async () => {
    if (!projectId) return;
    setLoadingValue(true);
    try {
      const { data } = await axios.post<{
        suggestions: Array<{ suggestion: string; estimatedSaving?: string }>;
      }>(END_POINTS.DASHBOARD.PROJECTS.VALUE_ENGINEERING(projectId));
      setValueSuggestions(data.suggestions ?? []);
      setValueOpen(true);
    } catch {
      Notify({
        content: "Failed to load suggestions",
        type: ToastTypes.Error,
      });
    } finally {
      setLoadingValue(false);
    }
  }, [projectId]);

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
      Notify({ content: "Descriptions generated", type: ToastTypes.Success });
    } catch (e) {
      console.error("Suggest descriptions failed:", e);
      Notify({
        content:
          axios.isAxiosError(e) && e.response?.data?.message
            ? String(e.response.data.message)
            : "Failed to generate descriptions",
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

  const handleFillRates = useCallback(async () => {
    if (!projectId) return;
    setPricing(true);
    try {
      await handleRunBoqPricing(projectId);
    } finally {
      setPricing(false);
    }
  }, [projectId, handleRunBoqPricing]);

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
            <Typography variant="h6" fontWeight={600} color="primary">
              Bill of Quantities
            </Typography>
            <Typography variant="body2" color="text.secondary" maxWidth="70%">
              Add items from the Quantity Takeoff tab (upload DWG/DXF and save
              to project) or add rows in the table below. Then generate
              descriptions, fill rates, and export.
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
            <Tooltip title="Generate descriptions, fill rates, export Excel/PDF, or tender pack.">
              <span>
                <Button
                  variant="outlined"
                  size="medium"
                  onClick={(e) => setActionsAnchor(e.currentTarget)}
                  endIcon={<MoreVertIcon />}
                >
                  Actions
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
                disabled={suggesting || items.length === 0}
                onClick={() => {
                  setActionsAnchor(null);
                  handleGenerateDescriptions();
                }}
              >
                <ListItemIcon sx={{ color: "primary.main" }}>
                  <AutoFixHighIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText
                  primary={suggesting ? "Generating…" : "Generate descriptions"}
                />
              </MenuItem>
              <MenuItem
                disabled={pricing || items.length === 0}
                onClick={() => {
                  setActionsAnchor(null);
                  handleFillRates();
                }}
              >
                <ListItemIcon sx={{ color: "success.main" }}>
                  <AttachMoneyIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText
                  primary={pricing ? "Filling…" : "Fill rates from prices"}
                />
              </MenuItem>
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
                <ListItemText primary="Export Excel" />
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
                <ListItemText primary="Export Tender Pack (detailed)" />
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
                <ListItemText primary="Export PDF" />
              </MenuItem>
            </Menu>
            <Tooltip title="Save your edits to the BOQ table to the project.">
              <span>
                <Button
                  variant="contained"
                  size="medium"
                  startIcon={<SaveIcon />}
                  onClick={handleSave}
                  disabled={saving}
                  sx={{ minWidth: 100 }}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
              </span>
            </Tooltip>
          </Box>
        </Box>

        <BoqTableEditable items={items} onItemsChange={setItems} />
      </Box>

      {/* Financial summary */}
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
          fontWeight={600}
          color="primary"
          gutterBottom
        >
          Financial summary
        </Typography>
        {!financialSummary ? (
          <Typography variant="body2" color="text.secondary">
            Add BOQ items (from Quantity Takeoff or manually) to see the total.
            Set a budget in the Settings tab to compare total vs budget and see
            variance.
          </Typography>
        ) : (
          <>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, mb: 2 }}>
              <Box>
                <Typography variant="body2" color="text.secondary">
                  Total
                </Typography>
                <Typography variant="h6">
                  {financialSummary.summary.total.toFixed(2)}
                </Typography>
                {items.length > 0 && financialSummary.summary.total === 0 && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    sx={{ mt: 0.5 }}
                  >
                    Fill rates from prices or enter rates in the table to see
                    total and variance.
                  </Typography>
                )}
              </Box>
              {financialSummary.summary.budget != null && (
                <>
                  <Box>
                    <Typography variant="body2" color="text.secondary">
                      Budget
                    </Typography>
                    <Typography variant="h6">
                      {financialSummary.summary.budget.toFixed(2)}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="body2" color="text.secondary">
                      Variance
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
                        `${financialSummary.summary.variance >= 0 ? "+" : ""}${financialSummary.summary.variance.toFixed(2)}`}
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
                      fontWeight={600}
                    >
                      {financialSummary.summary.withinBudget
                        ? "Within budget"
                        : "Over budget"}
                    </Typography>
                  </Box>
                </>
              )}
            </Box>
            {financialSummary.pareto.length > 0 && (
              <>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  gutterBottom
                >
                  Top items by cost (Pareto)
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Item</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell align="right">Amount</TableCell>
                        <TableCell align="right">Cumulative %</TableCell>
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
                            {p.amount.toFixed(2)}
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
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            AI will suggest ways to reduce cost (e.g. materials or scope).
          </Typography>
          <Button
            size="small"
            variant="outlined"
            startIcon={<LightbulbIcon />}
            onClick={handleGetValueSuggestions}
            disabled={loadingValue}
          >
            {loadingValue ? "Loading…" : "Get suggestions to reduce cost"}
          </Button>
          {valueSuggestions.length > 0 && (
            <>
              <Button
                size="small"
                sx={{ ml: 1 }}
                onClick={() => setValueOpen((o) => !o)}
                endIcon={valueOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              >
                {valueOpen ? "Hide suggestions" : "Show suggestions"}
              </Button>
              <Collapse in={valueOpen}>
                <Box component="ul" sx={{ mt: 1, pl: 2 }}>
                  {valueSuggestions.map((s, i) => (
                    <li key={i}>
                      <Typography variant="body2">{s.suggestion}</Typography>
                      {s.estimatedSaving && (
                        <Typography
                          variant="caption"
                          color="success.main"
                          display="block"
                        >
                          {s.estimatedSaving}
                        </Typography>
                      )}
                    </li>
                  ))}
                </Box>
              </Collapse>
            </>
          )}
        </Box>
      </Paper>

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
            fontWeight={600}
            color="primary"
            gutterBottom
          >
            Review suggested descriptions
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
                  <TableCell>Item</TableCell>
                  <TableCell>Current</TableCell>
                  <TableCell>Suggested</TableCell>
                  <TableCell width={120}>Action</TableCell>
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
                          Accept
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
            onClick={applyAllSuggestions}
          >
            Apply all
          </Button>
        </Paper>
      )}
    </Box>
  );
};

export default ProjectBoqView;
