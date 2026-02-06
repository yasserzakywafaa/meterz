import {
  DISCIPLINE_OPTIONS,
  TenderFormData,
} from "src/shared/types/bulkUpload";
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
  const handleTextChange =
    (field: keyof TenderFormData) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(field, e.target.value as TenderFormData[typeof field]);
    };

  const handleSelectChange = (e: SelectChangeEvent) => {
    onChange("discipline", e.target.value as TenderFormData["discipline"]);
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 3,
        mb: 3,
        borderColor: "divider",
        bgcolor: "background.paper",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <Typography
        variant="subtitle2"
        color="text.secondary"
        fontWeight={600}
        sx={{ mb: 2, textTransform: "uppercase", letterSpacing: 1.2 }}
      >
        Tender information (optional)
      </Typography>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            fullWidth
            size="small"
            variant="outlined"
            label="Tender Reference ID"
            placeholder="e.g. TND-2024-001"
            value={formData.tenderReferenceId}
            onChange={handleTextChange("tenderReferenceId")}
            disabled={disabled}
            InputLabelProps={{ shrink: true }}
            sx={{
              "& .MuiOutlinedInput-root": {
                backgroundColor: "action.hover",
              },
            }}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            fullWidth
            size="small"
            variant="outlined"
            type="date"
            label="Submission Deadline"
            value={formData.submissionDeadline}
            onChange={handleTextChange("submissionDeadline")}
            disabled={disabled}
            InputLabelProps={{ shrink: true }}
            sx={{
              "& .MuiOutlinedInput-root": {
                backgroundColor: "action.hover",
              },
            }}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <FormControl
            fullWidth
            size="small"
            disabled={disabled}
            sx={{
              "& .MuiOutlinedInput-root": {
                backgroundColor: "action.hover",
              },
            }}
          >
            <InputLabel id="discipline-label" shrink>
              Discipline / Trade
            </InputLabel>
            <Select
              labelId="discipline-label"
              label="Discipline / Trade"
              value={formData.discipline}
              onChange={handleSelectChange}
              notched
              variant="outlined"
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
