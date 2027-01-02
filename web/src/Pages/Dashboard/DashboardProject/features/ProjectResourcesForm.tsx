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

import { ActionButton, closeRowGap } from "@yasserzakywafaa/client-core/web/motion";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KBResourceSuggestionsPanel from "src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/KBResourceSuggestionsPanel";
import { Resource } from "src/shared/types/resource";
import SaveIcon from "@mui/icons-material/Save";
import { useApplicationContext } from "src/application/store/Provider";
import { useTranslation } from "react-i18next";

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

const RESOURCE_TYPE_VALUES: Resource["type"][] = ["material", "labor", "plant"];

interface ProjectResourcesFormProps {
  resources: Resource[];
  onChange: (resources: Resource[]) => void;
  /** Resolves with false when it failed. */
  onSave: () => Promise<boolean>;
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
  projectId,
}: ProjectResourcesFormProps) {
  const { t } = useTranslation("dashboard");
  const inWorkspace = !!useApplicationContext().store.state.auth.user?.workspaceId;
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
      sx={{
        p: 2.5,
        mt: 3,
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        }}
    >
      <Typography
        variant="h6"
        gutterBottom
        sx={{
          fontWeight: 600,
          mb: 1
        }}>
        {t("projectResources.title")}
      </Typography>
      <Alert severity="info">
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
          {t("projectResources.infoParagraph1")}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
          {t("projectResources.infoParagraph2")}
        </Typography>
      </Alert>
      {projectId && inWorkspace && (
        <KBResourceSuggestionsPanel
          projectId={projectId}
          existingResources={resources}
          onImportResources={onChange}
        />
      )}
      <TableContainer sx={{ my: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>
                <ColumnHeader
                  label={t("projectResources.columns.name")}
                  tooltip={t("projectResources.columns.nameTooltip")}
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label={t("projectResources.columns.type")}
                  tooltip={t("projectResources.columns.typeTooltip")}
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label={t("projectResources.columns.unit")}
                  tooltip={t("projectResources.columns.unitTooltip")}
                />
              </TableCell>
              <TableCell>
                <ColumnHeader
                  label={t("projectResources.columns.priceUrl")}
                  tooltip={t("projectResources.columns.priceUrlTooltip")}
                />
              </TableCell>
              <TableCell align="right">
                <ColumnHeader
                  label={t("projectResources.columns.defaultRate")}
                  tooltip={t("projectResources.columns.defaultRateTooltip")}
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
                      placeholder={t("projectResources.namePlaceholder")}
                      sx={{ minWidth: 160 }}
                    />
                    {r.sourceWorkspaceId && (
                      <Tooltip title={t("projectResources.workspaceTooltip")}>
                        <Chip
                          label={t("projectResources.workspaceChip")}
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
                      {RESOURCE_TYPE_VALUES.map((value) => (
                        <MenuItem key={value} value={value}>
                          {t(`projectResources.types.${value}`)}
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
                    placeholder={t("projectResources.unitPlaceholder")}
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
                    placeholder={t("projectResources.priceUrlPlaceholder")}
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
                    onClick={(e) => closeRowGap(e.currentTarget, () => remove(r._id))}
                    aria-label={t("projectResources.deleteAriaLabel")}
                    color="default"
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
          labelRowsPerPage={t("projectResources.rowsPerPage")}
          labelDisplayedRows={({ from, to, count }) =>
            t("projectResources.displayedRows", {
              from,
              to,
              count: count !== -1 ? count : `more than ${to}`,
            })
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
          {t("projectResources.addResource")}
        </Button>
        <ActionButton
          type="submit"
          variant="contained"
          size="small"
          startIcon={<SaveIcon />}
          onClick={async (e) => {
              if (!e.currentTarget.form?.checkValidity()) return false;
              e.preventDefault();
              return onSave();
            }}
          sx={{ borderRadius: 1.5 }}
        >
          {t("projectResources.saveResources")}
        </ActionButton>
      </Box>
    </Paper>
  );
}
