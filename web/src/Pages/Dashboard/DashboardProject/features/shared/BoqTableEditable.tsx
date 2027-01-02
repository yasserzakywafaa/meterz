import { Box, Button, IconButton, InputBase, MenuItem, Select, Tooltip } from "@mui/material";
import { AnimatedNumber, closeRowGap } from "@yasserzakywafaa/client-core/web/motion";
import { SortableRows, arrayMove, type SortableRowsProps } from "@yasserzakywafaa/client-core/web/sortable";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { BoqItem } from "src/shared/types/boq";
import LinePrice from "./LinePrice";
import { primaryAlpha } from "src/application/shared/themes";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { elementColorOf } from "src/shared/utils/elementOf";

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
  /** `renumbered` maps the old item number to the new one, for rows whose number changed. A deleted row is missing. */
  onItemsChange: (items: BoqItem[], renumbered?: Map<string, string>) => void;
  disabled?: boolean;
  currency?: string;
}

/** Below this width each item is a small block instead of a table row. */
const TABLE = "lg";

const tableSx = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.875rem",
  fontVariantNumeric: "tabular-nums",
  "& thead": {
    display: { xs: "none", [TABLE]: "table-header-group" },
    position: "sticky",
    top: 0,
    zIndex: 1,
    boxShadow: "0 1px 0 var(--mui-palette-borderStrong)",
  },
  "& th": {
    px: "13px",
    py: 1,
    whiteSpace: "nowrap",
    textAlign: "start",
    fontSize: "0.8125rem",
    fontWeight: 600,
    color: "text.secondary",
    bgcolor: "background.default",
  },
  "& th.num, & td.num": { textAlign: "end" },
  "& tbody": { display: { xs: "block", [TABLE]: "table-row-group" } },
  "& tbody tr": {
    display: { xs: "grid", [TABLE]: "table-row" },
    gridTemplateColumns: "24px minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 36px",
    columnGap: 1,
    px: { xs: 1, [TABLE]: 0 },
    py: { xs: 1.5, [TABLE]: 0 },
    borderBottom: 1,
    borderColor: "divider",
    "@media (hover: hover)": { "&:hover": { bgcolor: primaryAlpha(0.035) } },
  },
  "& td": { p: { xs: 0, [TABLE]: "4px" }, verticalAlign: "top" },
  // Names the value in the block layout, where the header row is hidden.
  "& td[data-label]::before": {
    content: "attr(data-label)",
    display: { xs: "block", [TABLE]: "none" },
    mt: 1,
    px: 1,
    fontSize: "0.8125rem",
    color: "text.secondary",
    textAlign: "start",
  },
} as const;

/** Reads as text in the table; its edges appear when it is pointed at or being edited. */
const fieldSx = {
  width: "100%",
  fontSize: "inherit",
  borderRadius: 1,
  border: 1,
  borderColor: { xs: "divider", [TABLE]: "transparent" },
  "&:hover": { borderColor: "borderStrong" },
  "&.Mui-focused": {
    borderColor: "primary.main",
    bgcolor: "background.paper",
    boxShadow: `0 0 0 1px var(--mui-palette-primary-main)`,
  },
  "&.Mui-disabled": { borderColor: "transparent" },
  "& .MuiInputBase-input": { px: 1, py: "6px", height: "auto", lineHeight: 1.45, outline: "none" },
  "&.MuiInputBase-multiline": { p: 0 },
  // an English text in an Arabic page keeps its own reading order ("90 kg/m³", not "kg/m³ 90"), at the side of the page
  "[dir=rtl] & textarea": { unicodeBidi: "plaintext", textAlign: "right" },
  // Where the browser can size a textarea to its text, that stays right when the layout or font changes.
  "@supports (field-sizing: content)": {
    "& textarea:not([aria-hidden])": { fieldSizing: "content", height: "auto !important" },
  },
} as const;

const numberSx = {
  ...fieldSx,
  "& input": {
    px: { xs: 0.75, [TABLE]: 1 },
    textAlign: { xs: "start", [TABLE]: "end" },
    MozAppearance: "textfield",
    "&::-webkit-outer-spin-button, &::-webkit-inner-spin-button": { WebkitAppearance: "none", m: 0 },
  },
} as const;

interface NumberFieldProps {
  label: string;
  value: number | undefined;
  onChange: (value: string) => void;
  disabled: boolean;
}

/** A number input that shows its value formatted (1,250.00) until it is focused. */
const NumberField = ({ label, value, onChange, disabled }: NumberFieldProps) => {
  const n = useNumberFormat();
  const [isEditing, setIsEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Selects the plain number once it has replaced the formatted one.
  useLayoutEffect(() => {
    if (isEditing) input.current?.select();
  }, [isEditing]);

  return (
    <InputBase
      inputRef={input}
      type={isEditing ? "number" : "text"}
      value={isEditing || value == null ? (value ?? "") : n(value)}
      placeholder="–"
      onFocus={() => setIsEditing(true)}
      onBlur={() => setIsEditing(false)}
      onChange={(e) => isEditing && onChange(e.target.value)}
      disabled={disabled}
      inputProps={{ "aria-label": label, min: 0, step: "any", inputMode: "decimal" }}
      sx={numberSx}
    />
  );
};

/** "1", "2", "3"… follow the position in the table. Codes from a takeoff ("C-1") belong to their item. */
const isNumberedByPosition = (items: BoqItem[]) => items.every((item, i) => item.item_no === String(i + 1));

const numberByPosition = (items: BoqItem[]) => ({
  items: items.map((item, i) => ({ ...item, item_no: String(i + 1) })),
  renumbered: new Map(items.map((item, i) => [item.item_no, String(i + 1)])),
});

/** BOQ items have no id of their own: one per row, for as long as the table is open. */
const useRowIds = (count: number) => {
  // From 1: dnd-kit reads 0 as "no id".
  const next = useRef(1);
  const ids = useRef<number[]>([]);
  while (ids.current.length < count) ids.current.push(next.current++);
  ids.current.length = count;
  return ids;
};

const BoqTableEditable = ({ items, onItemsChange, disabled = false, currency = "" }: BoqTableEditableProps) => {
  const { t } = useTranslation("dashboard");
  const n = useNumberFormat();
  const rowIds = useRowIds(items.length);

  const updateItem = (index: number, updates: Partial<BoqItem>) => {
    const next = items.map((item, i) => (i === index ? { ...item, ...updates } : item));
    // a rate that is typed in, or that is per another unit, is no market price any more
    if ("rate" in updates || "unit" in updates) {
      const { market, ...own } = next[index];
      if (market) next[index] = "unit" in updates ? { ...own, rate: undefined, amount: undefined } : own;
    }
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
      } else if ("rate" in updates) next[index] = { ...updated, amount: undefined };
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
    const next = numberByPosition(items.filter((_, i) => i !== index));
    rowIds.current = rowIds.current.filter((_, i) => i !== index);
    onItemsChange(next.items, next.renumbered);
  };

  const moveRow = (from: number, to: number) => {
    const moved = arrayMove(items, from, to);
    rowIds.current = arrayMove(rowIds.current, from, to);
    if (!isNumberedByPosition(items)) return onItemsChange(moved);
    const next = numberByPosition(moved);
    onItemsChange(next.items, next.renumbered);
  };

  /** What a screen reader says while a row is moved. */
  const say = (key: string, id: string | number, overId: string | number = id) => {
    const positionOf = (rowId: string | number) => rowIds.current.indexOf(Number(rowId)) + 1;
    return t(`boq.table.move.${key}`, { from: positionOf(id), to: positionOf(overId), total: items.length });
  };
  const moveTexts: SortableRowsProps<BoqItem>["accessibility"] = {
    screenReaderInstructions: { draggable: t("boq.table.move.instructions") },
    announcements: {
      onDragStart: ({ active }) => say("lifted", active.id),
      onDragOver: ({ active, over }) => (over ? say("over", active.id, over.id) : undefined),
      onDragEnd: ({ active, over }) => say("dropped", active.id, over?.id),
      onDragCancel: ({ active }) => say("cancelled", active.id),
    },
  };

  const withCurrency = (label: string) => (currency ? `${label} (${currency})` : label);
  const total = items.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? (item.amount ?? 0) : 0), 0);

  return (
    <Box sx={{ width: "100%", border: 1, borderColor: "divider", borderRadius: 1, bgcolor: "background.paper", overflow: "clip" }}>
      <Box component="table" sx={tableSx}>
        <thead>
          <tr>
            <Box component="th" scope="col" sx={{ width: disabled ? 84 : 100 }}>
              {t("boq.table.itemNo")}
            </Box>
            <th scope="col">{t("boq.table.description")}</th>
            <Box component="th" scope="col" className="num" sx={{ width: 104 }}>
              {t("boq.table.quantity")}
            </Box>
            <Box component="th" scope="col" sx={{ width: 92 }}>
              {t("boq.table.unit")}
            </Box>
            <Box component="th" scope="col" className="num" sx={{ width: 128 }}>
              {withCurrency(t("boq.table.rate"))}
            </Box>
            <Box component="th" scope="col" className="num" sx={{ width: 148 }}>
              {withCurrency(t("boq.table.amount"))}
            </Box>
            <Box component="th" scope="col" sx={{ width: "16%" }}>
              {t("boq.table.notes")}
            </Box>
            {!disabled && <Box component="th" sx={{ width: 44 }} />}
          </tr>
        </thead>

        <tbody>
          <SortableRows
            items={items}
            getId={(_, index) => rowIds.current[index]}
            onMove={moveRow}
            accessibility={moveTexts}
            renderRow={(item, { index, rowProps, handleProps, isLifted }) => (
              <tr
                ref={rowProps.ref}
                style={{ ...rowProps.style, ...(isLifted && { background: "var(--mui-palette-background-paper)" }) }}
              >
                <Box component="td" sx={{ whiteSpace: "nowrap", gridColumn: 1, gridRow: "1 / span 3" }}>
                  <Box
                    sx={{
                      display: "flex",
                      flexDirection: { xs: "column", [TABLE]: "row" },
                      alignItems: "center",
                      columnGap: 1,
                      minHeight: 34,
                      lineHeight: { xs: "34px", [TABLE]: "inherit" },
                    }}
                  >
                    {!disabled && (
                      <IconButton
                        size="small"
                        {...handleProps}
                        aria-label={t("boq.table.moveRow", { number: item.item_no })}
                        sx={{
                          order: { xs: 1, [TABLE]: 0 },
                          width: { xs: 34, [TABLE]: 24 },
                          height: 34,
                          color: "text.secondary",
                        }}
                      >
                        <DragIndicatorIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    )}
                    <Box
                      aria-hidden
                      sx={{
                        display: { xs: "none", [TABLE]: "block" },
                        width: 8,
                        height: 8,
                        bgcolor: elementColorOf(item.description) ?? "transparent",
                      }}
                    />
                    {item.item_no}
                  </Box>
                </Box>
                <Box component="td" sx={{ gridColumn: disabled ? "2 / -1" : "2 / 5", gridRow: 1 }}>
                  <InputBase
                    multiline
                    value={item.description}
                    onChange={(e) => updateItem(index, { description: e.target.value })}
                    disabled={disabled}
                    inputProps={{ "aria-label": t("boq.table.description") }}
                    sx={fieldSx}
                  />
                  <Box sx={{ px: 1 }}>
                    <LinePrice item={item} currency={currency} />
                  </Box>
                </Box>
                <Box component="td" className="num" data-label={t("boq.table.quantity")} sx={{ gridColumn: 2, gridRow: 2 }}>
                  <NumberField
                    label={t("boq.table.quantity")}
                    value={item.quantity}
                    onChange={(v) => updateItem(index, { quantity: parseFloat(v) || 0 })}
                    disabled={disabled}
                  />
                </Box>
                <Box component="td" data-label={t("boq.table.unit")} sx={{ gridColumn: 3, gridRow: 2 }}>
                  <Select
                    input={<InputBase />}
                    value={item.unit}
                    onChange={(e) => updateItem(index, { unit: e.target.value })}
                    disabled={disabled}
                    displayEmpty
                    inputProps={{ "aria-label": t("boq.table.unit") }}
                    sx={{
                      ...fieldSx,
                      "& .MuiSelect-icon": { fontSize: 18, opacity: 0.6 },
                      "& .MuiSelect-select.MuiSelect-select": { pr: "22px", minHeight: 0 },
                    }}
                  >
                    <MenuItem value="">
                      <em>{t("boq.table.selectUnit")}</em>
                    </MenuItem>
                    {[
                      ...(item.unit && !MEASUREMENT_UNITS.includes(item.unit) ? [item.unit] : []),
                      ...MEASUREMENT_UNITS,
                    ].map((u) => (
                      <MenuItem key={u} value={u}>
                        {u}
                      </MenuItem>
                    ))}
                  </Select>
                </Box>
                <Box component="td" className="num" data-label={t("boq.table.rate")} sx={{ gridColumn: 4, gridRow: 2 }}>
                  <NumberField
                    label={t("boq.table.rate")}
                    value={item.rate}
                    onChange={(v) => updateItem(index, { rate: v === "" ? undefined : parseFloat(v) || 0 })}
                    disabled={disabled}
                  />
                </Box>
                <Box
                  component="td"
                  className="num"
                  data-label={withCurrency(t("boq.table.amount"))}
                  sx={{ gridColumn: "4 / -1", gridRow: 3, fontWeight: 600, whiteSpace: "nowrap" }}
                >
                  <Box sx={{ px: 1, py: "7px", lineHeight: 1.45, textAlign: { xs: "start", [TABLE]: "end" } }}>
                    {item.amount != null && Number.isFinite(item.amount) ? n(item.amount) : "–"}
                  </Box>
                </Box>
                <Box component="td" data-label={t("boq.table.notes")} sx={{ gridColumn: "2 / 4", gridRow: 3 }}>
                  <InputBase
                    multiline
                    value={item.notes}
                    onChange={(e) => updateItem(index, { notes: e.target.value })}
                    disabled={disabled}
                    inputProps={{ "aria-label": t("boq.table.notes") }}
                    sx={{ ...fieldSx, "& .MuiInputBase-input": { ...fieldSx["& .MuiInputBase-input"], color: "text.secondary" } }}
                  />
                </Box>
                {!disabled && (
                  <Box component="td" sx={{ gridColumn: 5, gridRow: 1 }}>
                    <Tooltip title={t("boq.table.deleteRow")}>
                      <IconButton
                        size="small"
                        onClick={(e) => closeRowGap(e.currentTarget, () => removeRow(index))}
                        aria-label={t("boq.table.deleteRow")}
                        sx={{ width: 34, height: 34, color: "text.secondary", "&:hover": { color: "error.main" } }}
                      >
                        <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  </Box>
                )}
              </tr>
            )}
          />
        </tbody>
      </Box>

      {(items.length > 0 || !disabled) && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: 1.5,
            py: 1,
            bgcolor: "background.default",
          }}
        >
          {!disabled ? (
            <Button startIcon={<AddIcon />} onClick={addRow}>
              {t("boq.table.addRow")}
            </Button>
          ) : (
            <span />
          )}
          {items.length > 0 && (
            <Box sx={{ display: "flex", gap: 2, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              <span>{withCurrency(t("boq.total"))}</span>
              {total > 0 ? <AnimatedNumber value={total} format={n} /> : <span>–</span>}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};

export default BoqTableEditable;
