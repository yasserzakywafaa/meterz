import {
  Box,
  Button,
  Collapse,
  FormControl,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import { useState } from "react";
import { ProjectSettingsEmbedded, SteelUpliftFactors } from "src/shared/types/project";
import { DisciplineTrade, DISCIPLINE_OPTIONS } from "src/shared/types/bulkUpload";

export const PROJECT_TYPES = [
  { value: "", label: "—" },
  { value: "high-rise", label: "High-rise" },
  { value: "villa", label: "Villa" },
  { value: "hospital", label: "Hospital" },
  { value: "warehouse", label: "Warehouse" },
  { value: "commercial", label: "Commercial" },
  { value: "other", label: "Other" },
];

const RISK_PROFILES = [
  { value: "", label: "—" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const SMM_OPTIONS = [
  { value: "", label: "—" },
  { value: "NRM2", label: "NRM2" },
  { value: "CESMM4", label: "CESMM4" },
  { value: "custom", label: "Custom" },
];

export const CURRENCIES = [
  { value: "", label: "—" },
  { value: "EGP", label: "EGP" },
  { value: "USD", label: "USD" },
  { value: "EUR", label: "EUR" },
  { value: "GBP", label: "GBP" },
];

interface TenderInfo {
  referenceId?: string;
  submissionDeadline?: string;
  discipline?: DisciplineTrade;
}

interface ProjectSettingsFormProps {
  settings: ProjectSettingsEmbedded | undefined;
  onChange: (settings: ProjectSettingsEmbedded) => void;
  tenderInfo?: TenderInfo;
  onTenderInfoChange?: (tenderInfo: TenderInfo) => void;
  onSave: () => void;
  saving: boolean;
}

const DEFAULT_UPLIFT_FACTORS: Required<SteelUpliftFactors> = {
  slab: 19.5,
  wall: 22,
  beam: 27,
  column: 30,
  foundation: 22,
  default: 25,
};

const UPLIFT_FIELDS: { key: keyof SteelUpliftFactors; label: string }[] = [
  { key: "slab", label: "Slab" },
  { key: "beam", label: "Beam" },
  { key: "column", label: "Column" },
  { key: "wall", label: "Wall" },
  { key: "foundation", label: "Foundation" },
  { key: "default", label: "Default (fallback)" },
];

export default function ProjectSettingsForm({
  settings,
  onChange,
  tenderInfo,
  onTenderInfoChange,
  onSave,
  saving,
}: ProjectSettingsFormProps) {
  const s = settings ?? {};
  const location = s.location ?? {};
  const tender = tenderInfo ?? {};
  const [upliftExpanded, setUpliftExpanded] = useState(false);

  const update = (patch: Partial<ProjectSettingsEmbedded>) => {
    onChange({ ...s, ...patch });
  };

  const updateLocation = (patch: Partial<NonNullable<ProjectSettingsEmbedded["location"]>>) => {
    update({ location: { ...location, ...patch } });
  };

  const updateTender = (patch: Partial<TenderInfo>) => {
    onTenderInfoChange?.({ ...tender, ...patch });
  };

  const updateUplift = (key: keyof SteelUpliftFactors, value: number | undefined) => {
    const current = s.steelUpliftFactors ?? {};
    update({ steelUpliftFactors: { ...current, [key]: value } });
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
        borderRadius: 2,
        border: "1px solid",
        borderColor: "divider",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <Typography variant="h6" fontWeight={600} color="primary" gutterBottom sx={{ mb: 2 }}>
        Project settings
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Location, budget, and risk profile used for AI and pricing.
      </Typography>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            size="small"
            fullWidth
            label="Country"
            value={location.country ?? ""}
            onChange={(e) => updateLocation({ country: e.target.value || undefined })}
            placeholder="e.g. Egypt"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            size="small"
            fullWidth
            label="Region"
            value={location.region ?? ""}
            onChange={(e) => updateLocation({ region: e.target.value || undefined })}
            placeholder="e.g. Cairo"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Currency</InputLabel>
            <Select
              value={location.currency ?? ""}
              label="Currency"
              onChange={(e) => updateLocation({ currency: e.target.value || undefined })}
            >
              {CURRENCIES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Project type</InputLabel>
            <Select
              value={s.projectType ?? ""}
              label="Project type"
              onChange={(e) => update({ projectType: e.target.value || undefined })}
            >
              {PROJECT_TYPES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            size="small"
            fullWidth
            type="number"
            label="Budget (target cost)"
            value={s.budget ?? ""}
            onChange={(e) =>
              update({ budget: e.target.value === "" ? undefined : Number(e.target.value) })
            }
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Risk profile</InputLabel>
            <Select
              value={s.riskProfile ?? ""}
              label="Risk profile"
              onChange={(e) =>
                update({
                  riskProfile: (e.target.value as "" | "low" | "medium" | "high") || undefined,
                })
              }
            >
              {RISK_PROFILES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            size="small"
            fullWidth
            type="number"
            label="Contingency % (optional override)"
            value={s.contingencyPercent ?? ""}
            onChange={(e) =>
              update({
                contingencyPercent:
                  e.target.value === "" ? undefined : Number(e.target.value),
              })
            }
            inputProps={{ min: 0, max: 100, step: 0.5 }}
          />
        </Grid>

        <Grid size={{ xs: 12 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>SMM (Standard Method of Measurement)</InputLabel>
            <Select
              value={s.smm ?? ""}
              label="SMM (Standard Method of Measurement)"
              onChange={(e) => update({ smm: e.target.value || undefined })}
            >
              {SMM_OPTIONS.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        {/* Tender Information */}
        {onTenderInfoChange && (
          <>
            <Grid size={{ xs: 12 }}>
              <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 1 }} gutterBottom>
                Tender information
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                size="small"
                fullWidth
                label="Tender Reference ID"
                value={tender.referenceId ?? ""}
                onChange={(e) => updateTender({ referenceId: e.target.value || undefined })}
                placeholder="e.g. TND-2024-001"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                size="small"
                fullWidth
                type="date"
                label="Submission Deadline"
                value={tender.submissionDeadline ?? ""}
                onChange={(e) => updateTender({ submissionDeadline: e.target.value || undefined })}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl size="small" fullWidth>
                <InputLabel>Discipline / Trade</InputLabel>
                <Select
                  value={tender.discipline ?? DisciplineTrade.ALL}
                  label="Discipline / Trade"
                  onChange={(e) =>
                    updateTender({
                      discipline: (e.target.value as DisciplineTrade) || undefined,
                    })
                  }
                >
                  {DISCIPLINE_OPTIONS.map((o) => (
                    <MenuItem key={o.value} value={o.value}>
                      {o.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </>
        )}

        {/* Steel Uplift Factors */}
        <Grid size={{ xs: 12 }}>
          <Box
            onClick={() => setUpliftExpanded((v) => !v)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              cursor: "pointer",
              userSelect: "none",
              mt: 1,
            }}
          >
            <Typography variant="subtitle2" color="text.secondary">
              Steel uplift factors
            </Typography>
            {upliftExpanded ? (
              <ExpandLessIcon fontSize="small" color="action" />
            ) : (
              <ExpandMoreIcon fontSize="small" color="action" />
            )}
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
            Per-element rebar uplift applied during QTO. Industry defaults pre-filled.
          </Typography>
          <Collapse in={upliftExpanded}>
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              {UPLIFT_FIELDS.map(({ key, label }) => (
                <Grid key={key} size={{ xs: 12, sm: 4 }}>
                  <TextField
                    size="small"
                    fullWidth
                    type="number"
                    label={label}
                    value={s.steelUpliftFactors?.[key] ?? DEFAULT_UPLIFT_FACTORS[key]}
                    onChange={(e) =>
                      updateUplift(
                        key,
                        e.target.value === "" ? undefined : Number(e.target.value),
                      )
                    }
                    inputProps={{ min: 0, max: 100, step: 0.5 }}
                    InputProps={{
                      endAdornment: <InputAdornment position="end">%</InputAdornment>,
                    }}
                  />
                </Grid>
              ))}
            </Grid>
          </Collapse>
        </Grid>

        <Grid size={{ xs: 12 }}>
          <Button
            type="submit"
            variant="contained"
            startIcon={<SaveIcon />}
            disabled={saving}
            sx={{ borderRadius: 1.5 }}
          >
            {saving ? "Saving…" : "Save settings"}
          </Button>
        </Grid>
      </Grid>
    </Paper>
  );
}
