import { Button, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelTakeoff } from "src/shared/types/steel";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { stepOf, type SteelStep } from "../PdfReviewStep/steel/steelSteps";
import { ruleTitle } from "../PdfReviewStep/steel/steelText";

interface AssumedListProps {
  steel: SteelTakeoff;
  /** Opens the table beside the drawing at these lines. */
  onOpen: (step: SteelStep, ids: string[]) => void;
}

/** Steel that rules of Meterz supply where the drawings leave something out: each rule with its weight, until it is confirmed. */
const AssumedList = ({ steel, onOpen }: AssumedListProps) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const items = steel.assumed ?? [];
  const shown = roundToTotal(items.map((i) => i.kg), steel.assumed_kg ?? 0);
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2 }} data-assumed-list>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.assumed.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5, maxWidth: "75ch" }}>
        {t("bulkUpload.assumed.intro")} {steel.unconfirmed_kg > 0 && t("bulkUpload.assumed.onTop")}
      </Typography>
      <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 1 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
        <TableHead>
          <TableRow>
            <TableCell>{t("bulkUpload.assumed.rule")}</TableCell>
            <TableCell align="right">{t("bulkUpload.assumed.weight")}</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((i, n) => {
            const step = stepOf(i);
            return (
              <TableRow key={`${i.rule}|${i.element}`} data-assumed-item={i.rule}>
                <TableCell>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {ruleTitle(steel, i.rule, i18n.language)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {t(`bulkUpload.steel.element.${i.element}`)} × {i.count}
                  </Typography>
                </TableCell>
                <TableCell align="right">{t("bulkUpload.steel.kg", { v: fmt(shown[n]) })}</TableCell>
                <TableCell align="right" sx={{ py: 0.25 }}>
                  {step && (
                    <Button size="small" onClick={() => onOpen(step, i.ids)}>
                      {t("bulkUpload.assumed.see")}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow sx={{ "& td": { fontWeight: 700, borderBottom: 0 } }}>
            <TableCell>{t("bulkUpload.assumed.total")}</TableCell>
            <TableCell align="right">{t("bulkUpload.steel.kg", { v: fmt(steel.assumed_kg ?? 0) })}</TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
    </Paper>
  );
};

export default AssumedList;
