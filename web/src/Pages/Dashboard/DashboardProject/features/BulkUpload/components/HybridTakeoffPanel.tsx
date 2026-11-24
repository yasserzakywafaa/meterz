import {
  Alert,
  Box,
  Button,
  Collapse,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AggregatedBoqResult } from "src/shared/types/bulkUpload";

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: d }) : "–");

/**
 * Hybrid takeoff: what the AI read from the drawings and what the code computed from it,
 * line by line, with what is missing and what was assumed.
 */
const HybridTakeoffPanel = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const [open, setOpen] = useState(false);
  const h = result.hybrid;

  if (!h) {
    return result.hybridError ? (
      <Alert severity="info" sx={{ mb: 3 }}>
        {t("bulkUpload.hybrid.failed")}
      </Alert>
    ) : null;
  }

  return (
    <Paper elevation={0} sx={{ p: 2.5, mb: 3, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t("bulkUpload.hybrid.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("bulkUpload.hybrid.subtitle", { views: h.viewsRead, calls: h.calls })}
          </Typography>
          {result.codeOnly && (
            <Typography variant="body2" color="text.secondary">
              {t("bulkUpload.hybrid.codeOnly", {
                concrete: fmt(result.codeOnly.totalConcrete.volume_m3),
                steel: fmt(result.codeOnly.totalSteel.weight_tonnes),
              })}
            </Typography>
          )}
        </Box>
        <Button size="small" onClick={() => setOpen((o) => !o)} endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}>
          {open ? t("bulkUpload.hybrid.hide") : t("bulkUpload.hybrid.show")}
        </Button>
      </Box>

      {h.used && (!h.used.concrete || !h.used.steel) && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t("bulkUpload.hybrid.kept", {
            what: [!h.used.concrete && t("bulkUpload.hybrid.concrete"), !h.used.steel && t("bulkUpload.hybrid.steel")]
              .filter(Boolean)
              .join(", "),
          })}
        </Alert>
      )}

      {h.missing.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <strong>{t("bulkUpload.hybrid.missing")}</strong>
          <ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>
            {h.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Collapse in={open}>
        <TableContainer sx={{ mt: 2, overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t("bulkUpload.hybrid.element")}</TableCell>
                <TableCell align="right">{t("bulkUpload.hybrid.concrete")}</TableCell>
                <TableCell align="right">{t("bulkUpload.hybrid.steel")}</TableCell>
                <TableCell>{t("bulkUpload.hybrid.basis")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {h.lines.map((l, i) => (
                <TableRow key={`${l.description}-${i}`}>
                  <TableCell>
                    {l.description}
                    {l.warnings.length > 0 && (
                      <Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
                        {l.warnings.join("; ")}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">{fmt(l.concrete_m3)}</TableCell>
                  <TableCell align="right">{fmt(l.steel_kg / 1000, 3)}</TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {l.basis}
                      {l.evidence ? ` — “${l.evidence}”` : ""}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>{t("bulkUpload.hybrid.total")}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {fmt(h.totals.concrete_m3)}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {fmt(h.totals.steel_t, 3)}
                </TableCell>
                <TableCell>
                  {h.totals.plain_concrete_m3 > 0 && (
                    <Typography variant="caption" color="text.secondary">
                      {t("bulkUpload.hybrid.plain", { value: fmt(h.totals.plain_concrete_m3) })}
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {h.assumptions.length > 0 && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2">{t("bulkUpload.hybrid.assumptions")}</Typography>
            <ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>
              {h.assumptions.map((a) => (
                <li key={a}>
                  <Typography variant="body2" color="text.secondary">
                    {a}
                  </Typography>
                </li>
              ))}
            </ul>
          </Box>
        )}
        {h.warnings.length > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            {h.warnings.join(" ")}
          </Typography>
        )}
      </Collapse>
    </Paper>
  );
};

export default HybridTakeoffPanel;
