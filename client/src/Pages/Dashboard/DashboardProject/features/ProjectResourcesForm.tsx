import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";

import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KBResourceSuggestionsPanel from "src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/KBResourceSuggestionsPanel";
import { Resource } from "src/shared/types/resource";
import SaveIcon from "@mui/icons-material/Save";
import { primaryColor } from "src/application/shared/themes";

const ColumnHeader = ({
  label,
  tooltip,
}: {
  label: string;
  tooltip: string;
}) => (
  <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
    {label}
    <Tooltip title={tooltip} arrow>
      <InfoOutlinedIcon sx={{ fontSize: 14, opacity: 0.7 }} />
    </Tooltip>
  </Box>
);

const RESOURCE_TYPES: { value: Resource["type"]; label: string }[] = [
  { value: "material", label: "Material" },
  { value: "labor", label: "Labor" },
  { value: "plant", label: "Plant" },
];

interface ProjectResourcesFormProps {
  resources: Resource[];
  onChange: (resources: Resource[]) => void;
  onSave: () => void;
  saving: boolean;
  projectId?: string;
}

function newResource(): Resource {
  const now = new Date().toISOString();
  return {
    _id: crypto.randomUUID(),
    name: "",
    type: "material",
    unit: "",
    createdAt: now,
    updatedAt: now,
  };
}

const ROWS_PER_PAGE_OPTIONS = [10, 20];

export default function ProjectResourcesForm({
  resources,
  onChange,
  onSave,
  saving,
  projectId,
}: ProjectResourcesFormProps) {
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(ROWS_PER_PAGE_OPTIONS[0]);

  const totalPages = Math.ceil(resources.length / rowsPerPage) || 1;
  const effectivePage = Math.min(page, Math.max(0, totalPages - 1));
  const paginatedResources = resources.slice(
    effectivePage * rowsPerPage,
    effectivePage * rowsPerPage + rowsPerPage,
  );

  useEffect(() => {
    if (page > effectivePage) setPage(effectivePage);
  }, [resources.length, rowsPerPage, page, effectivePage]);

  const updateOne = (id: string, patch: Partial<Resource>) => {
    const now = new Date().toISOString();
    onChange(
      resources.map((r) =>
        r._id === id ? { ...r, ...patch, updatedAt: now } : r,
      ),
    );
  };

  const add = () => {
    onChange([...resources, newResource()]);
  };

  const remove = (id: string) => {
    onChange(resources.filter((r) => r._id !== id));
  };

  return (
    <Paper
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      sx={{
        p: 2.5,
        mt: 3,
        borderRadius: 2,
        border: "1px solid",
        borderColor: "divider",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <Typography
        variant="h6"
        color="primary"
        gutterBottom
        sx={{
          fontWeight: 600,
          mb: 1
        }}>
        Resource library
      </Typography>
      <Alert severity="info">
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1
          }}>
          Resources define the materials, labor, and plant items used in your
          project. When you click "Fill rates" on the BOQ tab, the system
          matches each BOQ item to a resource here by name and unit.
        </Typography>

        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 2
          }}>
          For each matched resource, rates are fetched from the Price URL (AI
          extracts the price from the linked webpage) or fall back to the
          Default Rate. <br /> A contingency factor from the project risk
          profile is then applied automatically.
        </Typography>
      </Alert>
      {projectId && (
        <KBResourceSuggestionsPanel
          projectId={projectId}
          existingResources={resources}
          onImportResources={onChange}
        />
      )}
      <TableContainer sx={{ my: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow
              sx={{
                bgcolor: primaryColor,
                "& th": { color: "white", fontWeight: 600 },
              }}
            >
              <TableCell>
                <ColumnHeader
                  label="Name"
                  tooltip="Used to match against BOQ item descriptions (fuzzy match)"
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label="Type"
                  tooltip="Categorizes the resource: Material, Labor, or Plant"
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label="Unit"
                  tooltip="Must match the BOQ item unit for automatic matching (e.g. 'tonnes', 'm2')"
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label="Price URL"
                  tooltip="URL of a webpage containing pricing. AI extracts the current price during Fill Rates"
                />
              </TableCell>
              <TableCell align="right">
                <ColumnHeader
                  label="Default rate"
                  tooltip="Fallback rate per unit when no Price URL is set or extraction fails"
                />
              </TableCell>
              <TableCell width={56} />
            </TableRow>
          </TableHead>
          <TableBody>
            {paginatedResources.map((r) => (
              <TableRow key={r._id} hover>
                <TableCell>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <TextField
                      size="small"
                      fullWidth
                      value={r.name}
                      onChange={(e) =>
                        updateOne(r._id, { name: e.target.value })
                      }
                      placeholder="e.g. Reinforcement steel"
                      sx={{ minWidth: 160 }}
                    />
                    {r.sourceWorkspaceId && (
                      <Tooltip title="Copied from workspace template">
                        <Chip
                          label="Workspace"
                          size="small"
                          variant="outlined"
                          sx={{ fontSize: "0.7rem", height: 20 }}
                        />
                      </Tooltip>
                    )}
                  </Box>
                </TableCell>
                <TableCell>
                  <FormControl size="small" sx={{ minWidth: 110 }}>
                    <Select
                      value={r.type}
                      onChange={(e) =>
                        updateOne(r._id, {
                          type: e.target.value as Resource["type"],
                        })
                      }
                    >
                      {RESOURCE_TYPES.map((o) => (
                        <MenuItem key={o.value} value={o.value}>
                          {o.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    value={r.unit}
                    onChange={(e) => updateOne(r._id, { unit: e.target.value })}
                    placeholder="tonnes, hour"
                    sx={{ width: 100 }}
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    fullWidth
                    value={r.defaultPriceUrl ?? ""}
                    onChange={(e) =>
                      updateOne(r._id, {
                        defaultPriceUrl: e.target.value || undefined,
                      })
                    }
                    placeholder="https://..."
                    sx={{ minWidth: 180 }}
                  />
                </TableCell>
                <TableCell align="right">
                  <TextField
                    size="small"
                    type="number"
                    value={r.defaultRate ?? ""}
                    onChange={(e) =>
                      updateOne(r._id, {
                        defaultRate:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                    inputProps={{ min: 0, step: 0.01 }}
                    sx={{ width: 100 }}
                  />
                </TableCell>
                <TableCell>
                  <IconButton
                    size="small"
                    onClick={() => remove(r._id)}
                    aria-label="Delete"
                    color="error"
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={resources.length}
          page={effectivePage}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={ROWS_PER_PAGE_OPTIONS}
          labelRowsPerPage="Rows per page:"
          labelDisplayedRows={({ from, to, count }) =>
            `${from}–${to} of ${count !== -1 ? count : `more than ${to}`}`
          }
        />
      </TableContainer>
      <Box sx={{ display: "flex", gap: 1 }}>
        <Button
          type="button"
          variant="outlined"
          size="small"
          startIcon={<AddIcon />}
          onClick={add}
          sx={{ borderRadius: 1.5 }}
        >
          Add resource
        </Button>
        <Button
          type="submit"
          variant="contained"
          size="small"
          startIcon={<SaveIcon />}
          disabled={saving}
          sx={{ borderRadius: 1.5 }}
        >
          {saving ? "Saving…" : "Save resources"}
        </Button>
      </Box>
    </Paper>
  );
}
