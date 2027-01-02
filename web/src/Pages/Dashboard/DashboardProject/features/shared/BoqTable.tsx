import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { BoqItem } from "src/shared/types/boq";
import { elementColorOf } from "src/shared/utils/elementOf";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";

interface BoqTableProps {
  items: BoqItem[];
  showRateAmount?: boolean;
}

const numberCell = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as const;

/** On a phone the notes sit under the description, so the quantity stays in view. */
const fromMd = { display: { xs: "none", md: "table-cell" } } as const;

/** Read-only BOQ. BoqTableEditable is the one the project's BOQ tab edits. */
const BoqTable = ({ items, showRateAmount = false }: BoqTableProps) => {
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
            {showRateAmount && (
              <>
                <TableCell align="right">{t("boq.table.rate")}</TableCell>
                <TableCell align="right">{t("boq.table.amount")}</TableCell>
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
              </TableCell>
              <TableCell align="right" sx={{ ...numberCell, fontWeight: 600 }}>
                {n(item.quantity)}
              </TableCell>
              <TableCell>{item.unit}</TableCell>
              {showRateAmount && (
                <>
                  <TableCell align="right" sx={numberCell}>
                    {item.rate != null ? n(item.rate) : "–"}
                  </TableCell>
                  <TableCell align="right" sx={numberCell}>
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
