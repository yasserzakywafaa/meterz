import {
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";

import { BoqItem } from "src/shared/types/boq";
import { primaryColorOpaqueThirty } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface BoqTableProps {
  items: BoqItem[];
  showRateAmount?: boolean;
}

const BoqTable = ({ items, showRateAmount = false }: BoqTableProps) => {
  const { t } = useTranslation("dashboard");

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table>
        <TableHead sx={{ bgcolor: primaryColorOpaqueThirty }}>
          <TableRow sx={{ bgcolor: primaryColorOpaqueThirty }}>
            <TableCell>
              <strong>{t("boq.table.itemNo")}</strong>
            </TableCell>
            <TableCell>
              <strong>{t("boq.table.description")}</strong>
            </TableCell>
            <TableCell>
              <strong>{t("boq.table.quantity")}</strong>
            </TableCell>
            <TableCell>
              <strong>{t("boq.table.unit")}</strong>
            </TableCell>
            {showRateAmount && (
              <>
                <TableCell align="right">
                  <strong>{t("boq.table.rate")}</strong>
                </TableCell>
                <TableCell align="right">
                  <strong>{t("boq.table.amount")}</strong>
                </TableCell>
              </>
            )}
            <TableCell>
              <strong>{t("boq.table.notes")}</strong>
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item, index) => (
            <TableRow key={item.item_no + index} hover>
              <TableCell>{item.item_no}</TableCell>
              <TableCell>{item.description}</TableCell>
              <TableCell>{item.quantity}</TableCell>
              <TableCell>{item.unit}</TableCell>
              {showRateAmount && (
                <>
                  <TableCell align="right">
                    {item.rate != null ? item.rate : "-"}
                  </TableCell>
                  <TableCell align="right">
                    {item.amount != null ? item.amount : "-"}
                  </TableCell>
                </>
              )}
              <TableCell>{item.notes}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

export default BoqTable;
