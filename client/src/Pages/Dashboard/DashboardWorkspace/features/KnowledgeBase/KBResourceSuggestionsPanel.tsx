import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useCallback, useState } from "react";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckIcon from "@mui/icons-material/Check";
import END_POINTS from "src/application/shared/endpoints";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { KBResourceSuggestion } from "src/shared/types/knowledgeBase";
import { Resource } from "src/shared/types/resource";
import axios from "src/application/shared/axiosConfig";
import { primaryColor } from "src/application/shared/themes";

interface KBResourceSuggestionsPanelProps {
  projectId: string;
  existingResources: Resource[];
  onImportResources: (resources: Resource[]) => void;
}

export default function KBResourceSuggestionsPanel({
  projectId,
  existingResources,
  onImportResources,
}: KBResourceSuggestionsPanelProps) {
  const [suggestions, setSuggestions] = useState<KBResourceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fetched, setFetched] = useState(false);
  const [imported, setImported] = useState<Set<string>>(new Set());

  const fetchSuggestions = useCallback(async () => {
    if (fetched) {
      setExpanded((v) => !v);
      return;
    }
    setLoading(true);
    setExpanded(true);
    try {
      const res = await axios.get(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.SUGGEST_RESOURCES(projectId),
        { withCredentials: true },
      );
      setSuggestions(res.data.results ?? []);
      setFetched(true);
    } catch (error) {
      console.error("Failed to fetch KB resource suggestions:", error);
      Notify({ content: "Failed to load suggestions", type: ToastTypes.Error });
    } finally {
      setLoading(false);
    }
  }, [projectId, fetched]);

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
      content: `Added "${suggestion.resourceName}" to resources`,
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
      Notify({ content: "All suggestions already imported", type: ToastTypes.Info });
      return;
    }

    onImportResources([...existingResources, ...newResources]);
    const names = new Set(newResources.map((r) => r.name));
    setImported((prev) => new Set([...prev, ...names]));
    Notify({
      content: `Imported ${newResources.length} resources from knowledge base`,
      type: ToastTypes.Success,
    });
  };

  return (
    <Box sx={{ mt: 1, mb: 1 }}>
      <Button
        size="small"
        variant="outlined"
        startIcon={
          loading ? (
            <CircularProgress size={16} />
          ) : (
            <AutoAwesomeIcon fontSize="small" />
          )
        }
        endIcon={
          <ExpandMoreIcon
            sx={{
              transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform 0.2s",
            }}
          />
        }
        onClick={fetchSuggestions}
        disabled={loading}
        sx={{ borderRadius: 1.5, textTransform: "none" }}
      >
        KB Suggestions
      </Button>

      <Collapse in={expanded && !loading}>
        {suggestions.length === 0 && fetched ? (
          <Alert severity="info" sx={{ mt: 1 }}>
            No resource suggestions available yet. Upload previous project files to the
            workspace Knowledge Base to get AI-powered suggestions.
          </Alert>
        ) : suggestions.length > 0 ? (
          <Paper variant="outlined" sx={{ mt: 1, p: 1.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", mb: 1 }}>
              <Typography variant="subtitle2" color="text.secondary">
                Suggested from knowledge base ({suggestions.length})
              </Typography>
              <Button size="small" onClick={handleImportAll} sx={{ textTransform: "none" }}>
                Import all new
              </Button>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ "& th": { fontWeight: 600, fontSize: "0.8rem" } }}>
                    <TableCell>Resource</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Unit</TableCell>
                    <TableCell align="right">Avg. Rate</TableCell>
                    <TableCell align="center">Seen</TableCell>
                    <TableCell width={80} align="center" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {suggestions.map((s) => {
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
                          <Typography variant="body2">{s.resourceName}</Typography>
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
                          <Typography variant="body2" color="text.secondary">
                            {s.unit}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" fontWeight={500}>
                            {s.suggestedRate.toLocaleString()}
                            {s.currency ? ` ${s.currency}` : ""}
                          </Typography>
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip title={`Found in ${s.occurrences} knowledge base entries`}>
                            <Chip
                              label={`${s.occurrences}x`}
                              size="small"
                              sx={{ fontSize: "0.7rem", height: 20, minWidth: 32 }}
                            />
                          </Tooltip>
                        </TableCell>
                        <TableCell align="center">
                          {disabled ? (
                            <CheckIcon fontSize="small" color="success" />
                          ) : (
                            <Button
                              size="small"
                              variant="text"
                              onClick={() => handleImport(s)}
                              sx={{ textTransform: "none", minWidth: 60 }}
                            >
                              Add
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        ) : null}
      </Collapse>
    </Box>
  );
}
