import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import LinePrice from "./LinePrice";
import { BoqItem } from "src/shared/types/boq";
import { elementColorOf } from "src/shared/utils/elementOf";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";

interface BoqTableProps {
  items: BoqItem[];
  /** with rates and amounts in this currency; left out: quantities only */
  currency?: string;
}

const numberCell = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as const;

/** On a phone the notes sit under the description, so the quantity stays in view. */
const fromMd = { display: { xs: "none", md: "table-cell" } } as const;

/** Read-only BOQ. BoqTableEditable is the one the project's BOQ tab edits. */
const BoqTable = ({ items, currency }: BoqTableProps) => {
  const { t } = useTranslation("dashboard");
  const n = useNumberFormat();
  const withNotes = items.some((i) => i.notes);

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" sx={{ "& td": { verticalAlign: "top" }, "& th, & td": { px: { xs: 1, md: 2 } }, "& tbody tr:last-of-type td": { border: 0 } }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{t("boq.table.itemNo")}</TableCell>
            <TableCell>{t("boq.table.description")}</TableCell>
            <TableCell align="right">{t("boq.table.quantity")}</TableCell>
            <TableCell>{t("boq.table.unit")}</TableCell>
            {currency && (
              <>
                <TableCell align="right" sx={fromMd}>{t("boq.table.rate")}</TableCell>
                <TableCell align="right" sx={{ ...fromMd, whiteSpace: "nowrap" }}>{t("boq.table.amount")} ({currency})</TableCell>
              </>
            )}
            {withNotes && <TableCell sx={fromMd}>{t("boq.table.notes")}</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item, index) => (
            <TableRow key={item.item_no + index} hover>
              <TableCell sx={numberCell}>
                <Box
                  component="span"
                  aria-hidden
                  sx={{
                    display: "inline-block",
                    width: 8,
                    height: 8,
                    marginInlineEnd: 1,
                    bgcolor: elementColorOf(item.description) ?? "transparent",
                  }}
                />
                {item.item_no}
              </TableCell>
              <TableCell sx={{ width: { md: "32%" }, fontWeight: 500 }}>
                <bdi>{item.description}</bdi>
                {item.notes && (
                  <Typography variant="body2" sx={{ display: { md: "none" }, color: "text.secondary", overflowWrap: "anywhere" }}>
                    <bdi>{item.notes}</bdi>
                  </Typography>
                )}
                {currency && <LinePrice item={item} currency={currency} phone />}
              </TableCell>
              <TableCell align="right" sx={{ ...numberCell, fontWeight: 600 }}>
                {n(item.quantity)}
              </TableCell>
              <TableCell>{item.unit}</TableCell>
              {currency && (
                <>
                  <TableCell align="right" sx={{ ...numberCell, ...fromMd }}>
                    {item.rate != null ? n(item.rate) : "–"}
                  </TableCell>
                  <TableCell align="right" sx={{ ...numberCell, ...fromMd }}>
                    {item.amount != null ? n(item.amount) : "–"}
                  </TableCell>
                </>
              )}
              {withNotes && <TableCell sx={{ ...fromMd, color: "text.secondary" }}><bdi>{item.notes}</bdi></TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

export default BoqTable;
