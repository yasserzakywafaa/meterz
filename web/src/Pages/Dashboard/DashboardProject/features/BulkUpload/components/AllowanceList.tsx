import { Box, Button, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelTakeoff } from "src/shared/types/steel";
import { isolate } from "src/shared/utils/isolate";
import { roughly } from "../resultFacts";
import { useBulkUploadContext } from "../store/Provider";
import { stepOf, type SteelStep } from "../PdfReviewStep/steel/steelSteps";
import { reasonText } from "../PdfReviewStep/steel/steelText";

interface AllowanceListProps {
  steel: SteelTakeoff;
  /** Opens the table beside the drawing at these lines. */
  onFillIn: (step: SteelStep, ids: string[]) => void;
}

const fromSm = { display: { xs: "none", sm: "table-cell" } };

/** What the allowance covers: every kind of bars that is not in the counted steel, also those without a figure. */
const AllowanceList = ({ steel, onFillIn }: AllowanceListProps) => {
  const { t } = useTranslation("dashboard");
  const whole = useNumberFormat(0);
  const { store, manager } = useBulkUploadContext();
  const allowance = steel.allowance!;
  const about = (kg: number) => t("bulkUpload.allowance.about", { kg: whole(roughly(kg)) });
  /** no kind has a figure: there is no allowance, only what is open */
  const none = allowance.kg === null;
  const unknown = allowance.items.filter((i) => i.kg === null).length;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2 }} data-allowance-list>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
        {t(none ? "bulkUpload.allowance.openTitle" : "bulkUpload.allowance.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5, maxWidth: "75ch" }}>
        {t(none ? "bulkUpload.allowance.openIntro" : "bulkUpload.allowance.intro")}
      </Typography>
      <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 1 }, textAlign: "start", verticalAlign: "top" }, "& .MuiTableCell-alignRight": { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: { sm: "28%" } }}>{t("bulkUpload.allowance.bars")}</TableCell>
            <TableCell sx={fromSm}>{t("bulkUpload.allowance.missing")}</TableCell>
            <TableCell align="right">{t(none ? "bulkUpload.assumed.weight" : "bulkUpload.allowance.weight")}</TableCell>
            <TableCell sx={fromSm} />
          </TableRow>
        </TableHead>
        <TableBody>
          {allowance.items.map((i) => {
            const line = steel.lines.find((l) => l.id === i.ids[0])!;
            const sections = i.check === "sections";
            const step = stepOf(line);
            const name = sections
              ? t("bulkUpload.allowance.sections", { sheet: isolate(line.sheet) })
              : `${t(`bulkUpload.steel.element.${i.element}`)}: ${t(`bulkUpload.steel.role.${i.what.replace(" ", "_")}` as never)} × ${i.count}`;
            const why = sections ? t("bulkUpload.steel.decide.sectionsText", { what: isolate(line.evidence) }) : reasonText(i.reason, t);
            const action = sections ? (
              <ActionButton size="small" disabled={store.state.isProcessing} onClick={() => manager.correct([{ kind: "sections", line: i.ids[0] }])}>
                {t("bulkUpload.steel.decide.compared")}
              </ActionButton>
            ) : (
              step && (
                <Button size="small" onClick={() => onFillIn(step, i.ids)}>
                  {t("bulkUpload.steel.complete")}
                </Button>
              )
            );
            return (
              <TableRow key={i.ids[0]} data-allowance-item={i.kg ?? "unknown"}>
                <TableCell>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {name}
                  </Typography>
                  <Box sx={{ display: { sm: "none" } }}>
                    <Typography variant="body2" color="textSecondary" dir="auto" sx={{ overflowWrap: "anywhere", textAlign: "start", "&::first-letter": { textTransform: "uppercase" } }}>
                      {why}
                    </Typography>
                    <Box sx={{ marginInlineStart: -0.75 }}>{action}</Box>
                  </Box>
                </TableCell>
                <TableCell sx={fromSm}>
                  <Typography variant="body2" color="textSecondary" dir="auto" sx={{ overflowWrap: "anywhere", textAlign: "start", "&::first-letter": { textTransform: "uppercase" } }}>
                    {why}
                  </Typography>
                </TableCell>
                <TableCell align="right">{i.kg === null ? t("bulkUpload.allowance.unknown") : about(i.kg)}</TableCell>
                <TableCell align="right" sx={{ ...fromSm, py: 0.25 }}>
                  {action}
                </TableCell>
              </TableRow>
            );
          })}
          {!none && (
            <TableRow sx={{ "& td": { fontWeight: 700, borderBottom: 0 } }}>
              <TableCell>{t("bulkUpload.allowance.total")}</TableCell>
              <TableCell sx={{ ...fromSm, fontWeight: "400 !important", color: "text.secondary" }}>{unknown > 0 && t("bulkUpload.allowance.without", { count: unknown })}</TableCell>
              <TableCell align="right">{about(allowance.kg!)}</TableCell>
              <TableCell sx={fromSm} />
            </TableRow>
          )}
        </TableBody>
      </Table>
      {!none && unknown > 0 && (
        <Typography variant="body2" color="textSecondary" sx={{ display: { sm: "none" }, mt: 0.5 }}>
          {t("bulkUpload.allowance.without", { count: unknown })}
        </Typography>
      )}
    </Paper>
  );
};

export default AllowanceList;
