import {
  Box,
  Button,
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
  TableRow,
  TextField,
  Typography,
} from "@mui/material";

import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import { Resource } from "src/shared/types/resource";
import SaveIcon from "@mui/icons-material/Save";
import { primaryColor } from "src/application/shared/themes";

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

export default function ProjectResourcesForm({
  resources,
  onChange,
  onSave,
  saving,
}: ProjectResourcesFormProps) {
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
        fontWeight={600}
        color="primary"
        gutterBottom
        sx={{ mb: 1 }}
      >
        Resource library
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Define materials, labor, and plant for rate buildup. Link optional price
        URL or set a default rate.
      </Typography>

      <TableContainer sx={{ mb: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow
              sx={{
                bgcolor: primaryColor,
                "& th": { color: "white", fontWeight: 600 },
              }}
            >
              <TableCell>Name</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Unit</TableCell>
              <TableCell>Price URL</TableCell>
              <TableCell align="right">Default rate</TableCell>
              <TableCell width={56} />
            </TableRow>
          </TableHead>
          <TableBody>
            {resources.map((r) => (
              <TableRow key={r._id} hover>
                <TableCell>
                  <TextField
                    size="small"
                    fullWidth
                    value={r.name}
                    onChange={(e) => updateOne(r._id, { name: e.target.value })}
                    placeholder="e.g. Reinforcement steel"
                    sx={{ minWidth: 160 }}
                  />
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
