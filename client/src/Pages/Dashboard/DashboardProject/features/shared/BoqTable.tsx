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

interface BoqTableProps {
  items: BoqItem[];
  showRateAmount?: boolean;
  headerBgColor?: string;
}

const BoqTable = ({
  items,
  showRateAmount = false,
  headerBgColor = primaryColorOpaqueThirty,
}: BoqTableProps) => {
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table>
        <TableHead sx={{ bgcolor: headerBgColor }}>
          <TableRow sx={{ bgcolor: headerBgColor }}>
            <TableCell>
              <strong>Item No.</strong>
            </TableCell>
            <TableCell>
              <strong>Description</strong>
            </TableCell>
            <TableCell>
              <strong>Quantity</strong>
            </TableCell>
            <TableCell>
              <strong>Unit</strong>
            </TableCell>
            {showRateAmount && (
              <>
                <TableCell align="right">
                  <strong>Rate</strong>
                </TableCell>
                <TableCell align="right">
                  <strong>Amount</strong>
                </TableCell>
              </>
            )}
            <TableCell>
              <strong>Notes</strong>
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
