import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import axios from "src/application/shared/axiosConfig";
import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import { AggregatedBoqResult, BoqComparison } from "src/shared/types/bulkUpload";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { gapReasons, takeoffFacts } from "../PdfReviewStep/reviewSummary";
import { steelPartial } from "../resultFacts";
import PartialLabel from "../PdfReviewStep/steel/PartialLabel";

const variance = (pct: number | null) => {
  if (pct == null) return { label: null, color: "default" as const };
  const a = Math.abs(pct);
  return { label: `${pct > 0 ? "+" : ""}${pct}%`, color: a <= 5 ? ("success" as const) : a <= 15 ? ("warning" as const) : ("error" as const) };
};

/** The client's BOQ (a file) against ours, element by element, with the usual reasons for a gap. */
const ClientBoqCompare = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { connection, store } = useBulkUploadContext();
  const { pdfTakeoff } = store.state;
  const groupName = (g: string) => String(t(`bulkUpload.steelResults.group.${g}` as never, { defaultValue: g.toLowerCase() } as never));
  const [cmp, setCmp] = useState<BoqComparison | null>(null);
  const [cmpFile, setCmpFile] = useState<File | null>(null);
  const [cmpError, setCmpError] = useState("");
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const compare = async (file: File) => {
    setLoading(true);
    setCmpError("");
    try {
      const body = new FormData();
      body.append("clientBoq", file);
      body.append("items", JSON.stringify(result.mergedBoq?.items || []));
      const { data } = await axios.post<BoqComparison>(connection.endpoints.COMPARE_BOQ, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setCmp(data);
      setCmpFile(file);
    } catch (err) {
      setCmpError(isAxiosError(err) && err.response?.data?.message ? err.response.data.message : t("bulkUpload.steelResults.unreadable"));
    } finally {
      setLoading(false);
    }
  };

  // a number was corrected on this page: the same file against the new quantities
  useEffect(() => {
    if (cmpFile) void compare(cmpFile);
  }, [result.mergedBoq]);

  const gap = cmp?.rows.some((r) => r.diffPct === null || Math.abs(r.diffPct) > 5);
  const reasons = gap && pdfTakeoff ? gapReasons(takeoffFacts(pdfTakeoff), result.steel?.partial ? result.steel.open.length : 0) : [];

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mt: 4 }} data-client-boq>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
        <Box sx={{ marginInlineEnd: "auto" }}>
          <Typography variant="h6" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.steelResults.compare")}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {t("bulkUpload.steelResults.compareHint")}
          </Typography>
        </Box>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xlsm,.csv"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) compare(f);
            e.target.value = "";
          }}
        />
        <Button
          variant="outlined"
          startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <UploadFileIcon />}
          disabled={loading}
          onClick={() => input.current?.click()}
        >
          {t(cmp ? "bulkUpload.steelResults.another" : "bulkUpload.steelResults.upload")}
        </Button>
      </Box>
      {cmpError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {cmpError}
        </Alert>
      )}
      {cmp && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
            {t("bulkUpload.steelResults.read", { file: cmpFile?.name, sheet: cmp.sheet, count: cmp.readRows })}
          </Typography>
          {result.steel?.partial && (
            <Alert severity="warning" sx={{ mb: 1.5 }}>
              {t("bulkUpload.steelResults.partialCompare")}
            </Alert>
          )}
          <TableContainer>
            <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end" }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
              <TableHead>
                <TableRow>
                  <TableCell>{t("bulkUpload.steelResults.item")}</TableCell>
                  <TableCell align="right">Meterz</TableCell>
                  <TableCell align="right">{t("bulkUpload.steelResults.client")}</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{t("bulkUpload.steelResults.difference")}</TableCell>
                  <TableCell align="right" />
                </TableRow>
              </TableHead>
              <TableBody>
                {cmp.rows.map((r) => {
                  const v = variance(r.diffPct);
                  return (
                    <TableRow key={`${r.kind}|${r.group}`}>
                      <TableCell>
                        {t(r.kind === "steel" ? "bulkUpload.steelResults.steelOf" : "bulkUpload.steelResults.concreteOf", { group: groupName(r.group) })}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        {fmt(r.ours)} {r.unit}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        {r.client ? `${fmt(r.client)} ${r.unit}` : "–"}
                      </TableCell>
                      <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" }, fontVariantNumeric: "tabular-nums" }}>
                        {r.diff > 0 ? "+" : ""}
                        {fmt(r.diff)} {r.unit}
                      </TableCell>
                      <TableCell align="right">
                        <Chip size="small" color={v.color} label={v.label ?? t("bulkUpload.steelResults.onlyOne")} />
                      </TableCell>
                    </TableRow>
                  );
                })}
                <TableRow sx={{ "& td": { fontWeight: 700 } }}>
                  <TableCell>
                    {t("bulkUpload.steelResults.totalSteel")} <PartialLabel steel={result.steel} missing={steelPartial(result)} />
                  </TableCell>
                  <TableCell align="right">{fmt(cmp.totals.steel.ours)} t</TableCell>
                  <TableCell align="right">{fmt(cmp.totals.steel.client)} t</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{fmt(cmp.totals.steel.ours - cmp.totals.steel.client)} t</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
          {reasons.length > 0 && (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              {t("bulkUpload.review.gapTitle")}
              <Box component="ul" sx={{ m: 0, mt: 0.5, paddingInlineStart: 2.5 }}>
                {reasons.map((r) => (
                  <li key={r.key}>
                    <Typography variant="body2">{t(`bulkUpload.review.reason.${r.key}`, { count: r.count, floors: r.floors })}</Typography>
                  </li>
                ))}
              </Box>
            </Alert>
          )}
          {cmp.unassigned.length > 0 && (
            <Typography variant="caption" color="textSecondary" sx={{ mt: 1, display: "block" }}>
              {t("bulkUpload.steelResults.unassigned", {
                rows: `${cmp.unassigned.slice(0, 8).map((u) => u.row).join(", ")}${cmp.unassigned.length > 8 ? "…" : ""}`,
              })}
            </Typography>
          )}
        </Box>
      )}
    </Paper>
  );
};

export default ClientBoqCompare;
