import {
  Button,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import { ProjectSettingsEmbedded } from "src/shared/types/project";
import { DisciplineTrade, DISCIPLINE_OPTIONS } from "src/shared/types/bulkUpload";
import { useTranslation } from "react-i18next";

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

export default function ProjectSettingsForm({
  settings,
  onChange,
  tenderInfo,
  onTenderInfoChange,
  onSave,
  saving,
}: ProjectSettingsFormProps) {
  const { t } = useTranslation("dashboard");
  const s = settings ?? {};
  const location = s.location ?? {};
  const tender = tenderInfo ?? {};

  const update = (patch: Partial<ProjectSettingsEmbedded>) => {
    onChange({ ...s, ...patch });
  };

  const updateLocation = (patch: Partial<NonNullable<ProjectSettingsEmbedded["location"]>>) => {
    update({ location: { ...location, ...patch } });
  };

  const updateTender = (patch: Partial<TenderInfo>) => {
    onTenderInfoChange?.({ ...tender, ...patch });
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
      <Typography
        variant="h6"
        color="primary"
        gutterBottom
        sx={{
          fontWeight: 600,
          mb: 2
        }}>
        {t("projectSettings.title")}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2,
        }}
      >
        {t("projectSettings.subtitle")}
      </Typography>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            size="small"
            fullWidth
            label={t("projectSettings.country")}
            value={location.country ?? ""}
            onChange={(e) => updateLocation({ country: e.target.value || undefined })}
            placeholder={t("projectSettings.countryPlaceholder")}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            size="small"
            fullWidth
            label={t("projectSettings.region")}
            value={location.region ?? ""}
            onChange={(e) => updateLocation({ region: e.target.value || undefined })}
            placeholder={t("projectSettings.regionPlaceholder")}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>{t("projectSettings.currency")}</InputLabel>
            <Select
              value={location.currency ?? ""}
              label={t("projectSettings.currency")}
              onChange={(e) => updateLocation({ currency: e.target.value || undefined })}
            >
              {CURRENCIES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.value ? o.label : t("projectSettings.blank")}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>{t("projectSettings.projectType")}</InputLabel>
            <Select
              value={s.projectType ?? ""}
              label={t("projectSettings.projectType")}
              onChange={(e) => update({ projectType: e.target.value || undefined })}
            >
              {PROJECT_TYPES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.value
                    ? t(`projectSettings.projectTypes.${o.value}`)
                    : t("projectSettings.blank")}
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
            label={t("projectSettings.budget")}
            value={s.budget ?? ""}
            onChange={(e) =>
              update({ budget: e.target.value === "" ? undefined : Number(e.target.value) })
            }
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>{t("projectSettings.riskProfile")}</InputLabel>
            <Select
              value={s.riskProfile ?? ""}
              label={t("projectSettings.riskProfile")}
              onChange={(e) =>
                update({
                  riskProfile: (e.target.value as "" | "low" | "medium" | "high") || undefined,
                })
              }
            >
              {RISK_PROFILES.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.value
                    ? t(`projectSettings.riskProfiles.${o.value}`)
                    : t("projectSettings.blank")}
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
            label={t("projectSettings.contingency")}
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
            <InputLabel>{t("projectSettings.smm")}</InputLabel>
            <Select
              value={s.smm ?? ""}
              label={t("projectSettings.smm")}
              onChange={(e) => update({ smm: e.target.value || undefined })}
            >
              {SMM_OPTIONS.map((o) => (
                <MenuItem key={o.value || "blank"} value={o.value}>
                  {o.value
                    ? t(`projectSettings.smmOptions.${o.value}`)
                    : t("projectSettings.blank")}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        {/* Tender Information */}
        {onTenderInfoChange && (
          <>
            <Grid size={{ xs: 12 }}>
              <Typography
                variant="subtitle2"
                gutterBottom
                sx={{
                  color: "text.secondary",
                  mt: 1
                }}>
                {t("projectSettings.tenderInfo")}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                size="small"
                fullWidth
                label={t("projectSettings.tenderReferenceId")}
                value={tender.referenceId ?? ""}
                onChange={(e) => updateTender({ referenceId: e.target.value || undefined })}
                placeholder={t("projectSettings.tenderReferencePlaceholder")}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                size="small"
                fullWidth
                type="date"
                label={t("projectSettings.submissionDeadline")}
                value={tender.submissionDeadline ?? ""}
                onChange={(e) => updateTender({ submissionDeadline: e.target.value || undefined })}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl size="small" fullWidth>
                <InputLabel>{t("projectSettings.discipline")}</InputLabel>
                <Select
                  value={tender.discipline ?? DisciplineTrade.ALL}
                  label={t("projectSettings.discipline")}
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

        <Grid size={{ xs: 12 }}>
          <Button
            type="submit"
            variant="contained"
            startIcon={<SaveIcon />}
            disabled={saving}
            sx={{ borderRadius: 1.5 }}
          >
            {saving ? t("projectSettings.saving") : t("projectSettings.saveSettings")}
          </Button>
        </Grid>
      </Grid>
    </Paper>
  );
}
