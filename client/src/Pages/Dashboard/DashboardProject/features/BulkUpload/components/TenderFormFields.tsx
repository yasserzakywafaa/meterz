import {
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  SelectChangeEvent,
  TextField,
  Typography,
} from "@mui/material";
import { DISCIPLINE_OPTIONS, TenderFormData } from "src/shared/types/bulkUpload";

interface TenderFormFieldsProps {
  formData: TenderFormData;
  onChange: <K extends keyof TenderFormData>(
    field: K,
    value: TenderFormData[K],
  ) => void;
  disabled: boolean;
}

const TenderFormFields = ({
  formData,
  onChange,
  disabled,
}: TenderFormFieldsProps) => {
  const handleTextChange = (field: keyof TenderFormData) => (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    onChange(field, e.target.value as TenderFormData[typeof field]);
  };

  const handleSelectChange = (e: SelectChangeEvent) => {
    onChange("discipline", e.target.value as TenderFormData["discipline"]);
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Typography
        variant="subtitle2"
        color="text.secondary"
        sx={{ mb: 2, textTransform: "uppercase", letterSpacing: 1 }}
      >
        Tender Information (Optional)
      </Typography>

      <Grid container spacing={2}>
        {/* Tender Reference ID */}
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            fullWidth
            size="small"
            label="Tender Reference ID"
            placeholder="e.g., TND-2024-001"
            value={formData.tenderReferenceId}
            onChange={handleTextChange("tenderReferenceId")}
            disabled={disabled}
            InputLabelProps={{ shrink: true }}
          />
        </Grid>

        {/* Submission Deadline */}
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            fullWidth
            size="small"
            type="date"
            label="Submission Deadline"
            value={formData.submissionDeadline}
            onChange={handleTextChange("submissionDeadline")}
            disabled={disabled}
            InputLabelProps={{ shrink: true }}
          />
        </Grid>

        {/* Discipline/Trade */}
        <Grid size={{ xs: 12, sm: 4 }}>
          <FormControl fullWidth size="small" disabled={disabled}>
            <InputLabel id="discipline-label" shrink>
              Discipline / Trade
            </InputLabel>
            <Select
              labelId="discipline-label"
              label="Discipline / Trade"
              value={formData.discipline}
              onChange={handleSelectChange}
              notched
            >
              {DISCIPLINE_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
      </Grid>
    </Paper>
  );
};

export default TenderFormFields;
