import {
  Box,
  Button,
  Divider,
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
} from "@mui/material";

import AddIcon from "@mui/icons-material/Add";
import { BoqItem } from "src/shared/types/boq";
import DeleteIcon from "@mui/icons-material/Delete";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

/** Common BOQ/construction measurement units for the Unit dropdown. */
const MEASUREMENT_UNITS = [
  "m³",
  "m²",
  "m",
  "mm",
  "tonnes",
  "kg",
  "no.",
  "each",
  "hour",
  "day",
  "lump sum",
  "item",
  "lot",
  "set",
];

interface BoqTableEditableProps {
  items: BoqItem[];
  onItemsChange: (items: BoqItem[]) => void;
  disabled?: boolean;
  currency?: string;
}

const BoqTableEditable = ({
  items,
  onItemsChange,
  disabled = false,
  currency = "",
}: BoqTableEditableProps) => {
  const { t } = useTranslation("dashboard");

  const updateItem = (index: number, updates: Partial<BoqItem>) => {
    const next = items.map((item, i) =>
      i === index ? { ...item, ...updates } : item,
    );
    // Auto-compute amount when quantity or rate changes
    if ("quantity" in updates || "rate" in updates) {
      const updated = next[index];
      if (
        updated.quantity != null &&
        updated.rate != null &&
        Number.isFinite(updated.quantity) &&
        Number.isFinite(updated.rate)
      ) {
        next[index] = {
          ...next[index],
          amount: Math.round(updated.quantity * updated.rate * 100) / 100,
        };
      }
    }
    onItemsChange(next);
  };

  const addRow = () => {
    const newItem: BoqItem = {
      item_no: String(items.length + 1),
      description: "",
      quantity: 0,
      unit: "",
      notes: "",
      rate: undefined,
      amount: undefined,
    };
    onItemsChange([...items, newItem]);
  };

  const removeRow = (index: number) => {
    const next = items
      .filter((_, i) => i !== index)
      .map((item, i) => ({
        ...item,
        item_no: String(i + 1),
      }));
    onItemsChange(next);
  };

  const inputSx = {
    "& .MuiOutlinedInput-root": {
      backgroundColor: "action.hover",
      "&.Mui-focused": {
        backgroundColor: "background.paper",
      },
    },
  };

  return (
    <>
      <Divider sx={{ mb: 2, width: "100%" }} />

      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Table size="small">
          <TableHead>
            <TableRow
              sx={{
                bgcolor: primaryColor,
                "& th": { color: "white", fontWeight: 600, border: 0 },
              }}
            >
              <TableCell sx={{ width: 100 }}>{t("boq.table.itemNo")}</TableCell>
              <TableCell>{t("boq.table.description")}</TableCell>
              <TableCell sx={{ width: 100 }}>{t("boq.table.quantity")}</TableCell>
              <TableCell sx={{ width: 80 }}>{t("boq.table.unit")}</TableCell>
              <TableCell sx={{ width: 150 }}>
                {t("boq.table.rate")}{currency && ` (${currency})`}
              </TableCell>
              <TableCell sx={{ width: 150 }}>
                {t("boq.table.amount")}{currency && ` (${currency})`}
              </TableCell>
              <TableCell>{t("boq.table.notes")}</TableCell>
              {!disabled && <TableCell sx={{ width: 56 }} align="center" />}
            </TableRow>
          </TableHead>

          <TableBody>
            {items.map((item, index) => (
              <TableRow
                key={index}
                hover
                sx={{ "&:hover": { bgcolor: "action.hover" } }}
              >
                <TableCell sx={{ fontWeight: 500 }}>{item.item_no}</TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    fullWidth
                    value={item.description}
                    onChange={(e) =>
                      updateItem(index, { description: e.target.value })
                    }
                    disabled={disabled}
                    variant="outlined"
                    inputProps={{ "aria-label": t("boq.table.description") }}
                    sx={inputSx}
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    type="number"
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(index, {
                        quantity: parseFloat(e.target.value) || 0,
                      })
                    }
                    disabled={disabled}
                    variant="outlined"
                    inputProps={{
                      "aria-label": t("boq.table.quantity"),
                      min: 0,
                      step: 0.01,
                    }}
                    sx={{ width: 90, ...inputSx }}
                  />
                </TableCell>
                <TableCell>
                  <FormControl
                    size="small"
                    fullWidth
                    sx={{ minWidth: 100, ...inputSx }}
                  >
                    <Select
                      value={item.unit}
                      onChange={(e) =>
                        updateItem(index, { unit: e.target.value })
                      }
                      disabled={disabled}
                      displayEmpty
                      inputProps={{ "aria-label": t("boq.table.unit") }}
                      sx={{
                        backgroundColor: "action.hover",
                        "&.Mui-focused": {
                          backgroundColor: "background.paper",
                        },
                      }}
                    >
                      <MenuItem value="">
                        <em>{t("boq.table.selectUnit")}</em>
                      </MenuItem>
                      {[
                        ...(item.unit && !MEASUREMENT_UNITS.includes(item.unit)
                          ? [item.unit]
                          : []),
                        ...MEASUREMENT_UNITS,
                      ].map((u) => (
                        <MenuItem key={u} value={u}>
                          {u}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    type="number"
                    value={item.rate ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateItem(index, {
                        rate: v === "" ? undefined : parseFloat(v) || 0,
                      });
                    }}
                    disabled={disabled}
                    variant="outlined"
                    inputProps={{
                      "aria-label": t("boq.table.rate"),
                      min: 0,
                      step: 0.01,
                    }}
                    sx={{ width: 90, ...inputSx }}
                  />
                </TableCell>
                <TableCell align="center" sx={{ fontWeight: 500 }}>
                  {item.amount != null && Number.isFinite(item.amount)
                    ? item.amount.toFixed(2)
                    : "—"}
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    fullWidth
                    multiline
                    maxRows={3}
                    value={item.notes}
                    onChange={(e) =>
                      updateItem(index, { notes: e.target.value })
                    }
                    disabled={disabled}
                    variant="outlined"
                    inputProps={{ "aria-label": t("boq.table.notes") }}
                    sx={inputSx}
                  />
                </TableCell>
                {!disabled && (
                  <TableCell align="center">
                    <IconButton
                      size="small"
                      onClick={() => removeRow(index)}
                      aria-label={t("boq.table.deleteRow")}
                      color="error"
                      sx={{
                        "&:hover": { bgcolor: "error.main", color: "white" },
                      }}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!disabled && (
          <Box sx={{ p: 1.5, borderTop: 1, borderColor: "divider" }}>
            <Button
              startIcon={<AddIcon />}
              onClick={addRow}
              size="medium"
              sx={{ color: primaryColor, fontWeight: 600 }}
            >
              {t("boq.table.addRow")}
            </Button>
          </Box>
        )}
      </TableContainer>
    </>
  );
};

export default BoqTableEditable;
