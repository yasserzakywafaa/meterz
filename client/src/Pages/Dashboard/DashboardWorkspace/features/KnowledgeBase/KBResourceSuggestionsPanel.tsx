import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useCallback, useEffect, useState } from "react";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckIcon from "@mui/icons-material/Check";
import END_POINTS from "src/application/shared/endpoints";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { KBResourceSuggestion } from "src/shared/types/knowledgeBase";
import { Resource } from "src/shared/types/resource";
import axios from "src/application/shared/axiosConfig";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface KBResourceSuggestionsPanelProps {
  projectId: string;
  existingResources: Resource[];
  onImportResources: (resources: Resource[]) => void;
}

const ROWS_PER_PAGE_OPTIONS = [10, 20];

const KBResourceSuggestionsPanel = ({
  projectId,
  existingResources,
  onImportResources,
}: KBResourceSuggestionsPanelProps) => {
  const { t } = useTranslation("dashboard");
  const [suggestions, setSuggestions] = useState<KBResourceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fetched, setFetched] = useState(false);
  const [imported, setImported] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(ROWS_PER_PAGE_OPTIONS[0]);

  const totalPages = Math.ceil(suggestions.length / rowsPerPage) || 1;
  const effectivePage = Math.min(page, Math.max(0, totalPages - 1));
  const paginatedSuggestions = suggestions.slice(
    effectivePage * rowsPerPage,
    effectivePage * rowsPerPage + rowsPerPage,
  );

  useEffect(() => {
    if (page > effectivePage) setPage(effectivePage);
  }, [suggestions.length, rowsPerPage, page, effectivePage]);

  const fetchSuggestionsRequest = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.SUGGEST_RESOURCES(projectId),
        { withCredentials: true },
      );
      setSuggestions(res.data.results ?? []);
      setFetched(true);
    } catch (error) {
      console.error("Failed to fetch KB resource suggestions:", error);
      Notify({ content: t("toasts.kbSuggestionsLoadFailed"), type: ToastTypes.Error });
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const handleAccordionChange = useCallback(
    (_: React.SyntheticEvent, isExpanded: boolean) => {
      setExpanded(isExpanded);
      if (isExpanded && !fetched && !loading) {
        fetchSuggestionsRequest();
      }
    },
    [fetched, loading, fetchSuggestionsRequest],
  );

  const handleImport = (suggestion: KBResourceSuggestion) => {
    const now = new Date().toISOString();
    const newResource: Resource = {
      _id: crypto.randomUUID(),
      name: suggestion.resourceName,
      type: suggestion.resourceType,
      unit: suggestion.unit,
      defaultRate: suggestion.suggestedRate,
      createdAt: now,
      updatedAt: now,
    };
    onImportResources([...existingResources, newResource]);
    setImported((prev) => new Set(prev).add(suggestion.resourceName));
    Notify({
      content: t("toasts.kbResourceAdded", { name: suggestion.resourceName }),
      type: ToastTypes.Success,
    });
  };

  const handleImportAll = () => {
    const now = new Date().toISOString();
    const newResources = suggestions
      .filter((s) => !imported.has(s.resourceName))
      .filter(
        (s) =>
          !existingResources.some(
            (r) =>
              r.name.toLowerCase() === s.resourceName.toLowerCase() &&
              r.unit.toLowerCase() === s.unit.toLowerCase(),
          ),
      )
      .map((s) => ({
        _id: crypto.randomUUID(),
        name: s.resourceName,
        type: s.resourceType,
        unit: s.unit,
        defaultRate: s.suggestedRate,
        createdAt: now,
        updatedAt: now,
      }));

    if (newResources.length === 0) {
      Notify({
        content: t("toasts.kbAllSuggestionsImported"),
        type: ToastTypes.Info,
      });
      return;
    }

    onImportResources([...existingResources, ...newResources]);
    const names = new Set(newResources.map((r) => r.name));
    setImported((prev) => new Set([...prev, ...names]));
    Notify({
      content: t("toasts.kbResourcesImported", { count: newResources.length }),
      type: ToastTypes.Success,
    });
  };

  return (
    <Accordion
      expanded={expanded}
      onChange={handleAccordionChange}
      disableGutters
      elevation={0}
      sx={{
        my: 3,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1.5,
        "&:before": { display: "none" },
        "&.Mui-expanded": {
          borderColor: primaryColor,
        },
      }}
    >
      <AccordionSummary
        expandIcon={
          loading ? (
            <CircularProgress size={20} />
          ) : (
            <ExpandMoreIcon
              sx={{
                color: expanded ? primaryColor : "text.secondary",
              }}
            />
          )
        }
        sx={{
          "& .MuiAccordionSummary-content": { my: 1 },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <AutoAwesomeIcon fontSize="small" sx={{ color: primaryColor }} />
          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 600,
              color: expanded ? primaryColor : "text.primary",
              textTransform: "none",
            }}
          >
            {t("knowledgeBase.suggestions.title")}
          </Typography>
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>
            ({suggestions.length})
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0 }}>
        {suggestions.length === 0 && fetched ? (
          <Alert severity="info">
            {t("knowledgeBase.suggestions.emptyAlert")}
          </Alert>
        ) : suggestions.length > 0 ? (
          <Paper variant="outlined" sx={{ p: 1.5 }}>
            <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1 }}>
              <Button
                size="small"
                variant="contained"
                onClick={handleImportAll}
                sx={{ textTransform: "none" }}
              >
                {t("knowledgeBase.suggestions.importAllNew")}
              </Button>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow
                    sx={{ "& th": { fontWeight: 600, fontSize: "0.8rem" } }}
                  >
                    <TableCell>{t("knowledgeBase.suggestions.columns.resource")}</TableCell>
                    <TableCell>{t("knowledgeBase.suggestions.columns.type")}</TableCell>
                    <TableCell>{t("knowledgeBase.suggestions.columns.unit")}</TableCell>
                    <TableCell align="right">{t("knowledgeBase.suggestions.columns.avgRate")}</TableCell>
                    <TableCell align="center">{t("knowledgeBase.suggestions.columns.seen")}</TableCell>
                    <TableCell width={80} align="center" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedSuggestions.map((s) => {
                    const alreadyExists = existingResources.some(
                      (r) =>
                        r.name.toLowerCase() === s.resourceName.toLowerCase() &&
                        r.unit.toLowerCase() === s.unit.toLowerCase(),
                    );
                    const wasImported = imported.has(s.resourceName);
                    const disabled = alreadyExists || wasImported;

                    return (
                      <TableRow key={`${s.resourceName}-${s.unit}`} hover>
                        <TableCell>
                          <Typography variant="body2">
                            {s.resourceName}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={s.resourceType}
                            size="small"
                            variant="outlined"
                            sx={{ fontSize: "0.7rem", height: 20 }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{
                            color: "text.secondary"
                          }}>
                            {s.unit}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" sx={{
                            fontWeight: 500
                          }}>
                            {s.suggestedRate.toLocaleString()}
                            {s.currency ? ` ${s.currency}` : ""}
                          </Typography>
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip
                            title={t("knowledgeBase.suggestions.foundInEntries", {
                              count: s.occurrences,
                            })}
                          >
                            <Chip
                              label={`${s.occurrences}x`}
                              size="small"
                              sx={{
                                fontSize: "0.7rem",
                                height: 20,
                                minWidth: 32,
                              }}
                            />
                          </Tooltip>
                        </TableCell>
                        <TableCell align="center">
                          {disabled ? (
                            <CheckIcon fontSize="small" color="success" />
                          ) : (
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => handleImport(s)}
                              sx={{ textTransform: "none", minWidth: 60 }}
                            >
                              {t("knowledgeBase.suggestions.add")}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <TablePagination
                component="div"
                count={suggestions.length}
                page={effectivePage}
                onPageChange={(_, newPage) => setPage(newPage)}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(e) => {
                  setRowsPerPage(parseInt(e.target.value, 10));
                  setPage(0);
                }}
                rowsPerPageOptions={ROWS_PER_PAGE_OPTIONS}
                labelRowsPerPage={t("knowledgeBase.suggestions.rowsPerPage")}
                labelDisplayedRows={({ from, to, count }) =>
                  t("knowledgeBase.suggestions.displayedRows", {
                    from,
                    to,
                    count: count !== -1 ? count : `more than ${to}`,
                  })
                }
              />
            </TableContainer>
          </Paper>
        ) : null}
      </AccordionDetails>
    </Accordion>
  );
};

export default KBResourceSuggestionsPanel;
