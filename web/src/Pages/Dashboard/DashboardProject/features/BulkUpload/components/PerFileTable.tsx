import { Chip, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { fileRole } from "../resultFacts";
import { steelPartial } from "../resultFacts";
import PartialLabel from "../PdfReviewStep/steel/PartialLabel";
import ConcreteLabel from "./ConcreteLabel";
import FileRoleText from "./FileRoleText";

/** On a phone: the file, its concrete and its steel; the rest would push them out of view. */
const fromSm = { display: { xs: "none", sm: "table-cell" } };
const onPhone = { display: { xs: "table-cell", sm: "none" } };

/** What each file gave. A file with schedules or sections only says so, instead of showing zeros. */
const PerFileTable = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const files = result.fileResults;
  const of = (i: number) => files[i].qtoResult.qto?.summary;
  const columns = [
    { key: "concreteM3", total: result.totalConcrete.volume_m3, value: (i: number) => of(i)?.concrete.volume_m3 ?? 0, label: <ConcreteLabel />, of: "concrete" },
    { key: "concreteT", total: result.totalConcrete.weight_tonnes, value: (i: number) => of(i)?.concrete.weight_tonnes ?? 0, sx: fromSm },
    { key: "steelT", total: result.totalSteel.weight_tonnes, value: (i: number) => of(i)?.steel.weight_tonnes ?? 0, label: <PartialLabel steel={result.steel} missing={steelPartial(result)} />, of: "steel" },
    { key: "steelM", total: result.totalSteel.length_m, value: (i: number) => of(i)?.steel.length_m ?? 0, sx: fromSm },
  ] as const;
  const shown = columns.map((c) => roundToTotal(files.map((_, i) => c.value(i)), c.total));
  const roles = files.map((f) => fileRole(f, result.steel));

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" sx={{ "& td, & th": { px: { xs: 1, sm: 2 } }, "& td": { verticalAlign: "top" }, "& .MuiTableCell-alignRight": { textAlign: "end", fontVariantNumeric: "tabular-nums" }, "& th": { fontWeight: 600, textAlign: "start" } }}>
        <TableHead>
          <TableRow>
            <TableCell>{t("bulkUpload.results.fileName")}</TableCell>
            {columns.map((c) => (
              <TableCell key={c.key} align="right" sx={"sx" in c ? c.sx : undefined}>
                {t(`bulkUpload.results.${c.key}`)}
              </TableCell>
            ))}
            <TableCell sx={fromSm}>{t("bulkUpload.results.status")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {files.map((f, i) => (
            <TableRow key={`${f.fileName}-${i}`} data-file-role={roles[i].role}>
              <TableCell sx={{ minWidth: { sm: 200 }, textAlign: "start" }}>
                <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                  <bdi>{f.fileName}</bdi>
                </Typography>
                <FileRoleText role={roles[i]} error={f.qtoResult.error} />
              </TableCell>
              {columns.map((c, k) => (
                <TableCell key={c.key} align="right" sx={"sx" in c ? c.sx : undefined}>
                  {roles[i].role === "quantities" ? fmt(shown[k][i]) : "–"}
                </TableCell>
              ))}
              <TableCell sx={{ ...fromSm, textAlign: "start" }}>
                <Chip size="small" variant="outlined" color={f.qtoResult.success ? "success" : "error"} label={t(f.qtoResult.success ? "bulkUpload.results.read" : "bulkUpload.results.failed")} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow sx={{ bgcolor: "background.default", "& td": { fontWeight: 700 } }}>
            <TableCell sx={{ textAlign: "start" }}>{t("bulkUpload.results.total")}</TableCell>
            {columns.map((c) => (
              <TableCell key={c.key} align="right" sx={{ ...("sx" in c ? c.sx : {}), "& .MuiChip-root": { minWidth: 130, display: { xs: "none", sm: "inline-flex" } } }}>
                <div>{fmt(c.total)}</div>
                {"label" in c && c.label}
              </TableCell>
            ))}
            <TableCell sx={{ ...fromSm, textAlign: "start" }}>{t("bulkUpload.results.filesRead", { done: files.filter((f) => f.qtoResult.success).length, count: files.length })}</TableCell>
          </TableRow>
          <TableRow sx={{ bgcolor: "background.default" }}>
            <TableCell colSpan={3} sx={{ ...onPhone, textAlign: "start" }}>
              {columns.map((c) =>
                "label" in c ? (
                  <Typography key={c.key} variant="body2" component="div" sx={{ mb: 1, "&:not(:has(.MuiChip-root))": { display: "none" } }}>
                    {t(`bulkUpload.review.${c.of}`)}
                    <div>{c.label}</div>
                  </Typography>
                ) : null,
              )}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
};

export default PerFileTable;
