import { Alert, Box, Paper, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelElement, SteelTakeoff } from "src/shared/types/steel";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { basisRows } from "../../resultFacts";
import { useBulkUploadContext } from "../../store/Provider";
import PartialLabel from "./PartialLabel";
import { shownKg } from "./steelSteps";
import { claimKey, floorText, reasonText, remarkText, ruleTitle } from "./steelText";

/** Rows that add up to the total. */
const Split = ({ title, rows, total, part }: { title: string; rows: [string, number][]; total: number; part: boolean }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const shown = roundToTotal(rows.map(([, kg]) => kg), total);
  return (
    <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
      <Typography variant="subtitle2" component="h4" sx={{ mb: 0.5 }}>
        {title}
        {part && ` (${t("bulkUpload.steel.partialShort")})`}
      </Typography>
      <Table size="small">
        <TableBody>
          {rows.map(([name], i) => (
            <TableRow key={name}>
              <TableCell sx={{ px: 0, textAlign: "start" }}>{name}</TableCell>
              <TableCell sx={{ px: 0, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" }}>{t("bulkUpload.steel.kg", { v: fmt(shown[i]) })}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
};

/** What the total rests on: every kilogram is in exactly one row, and the rows add up to the total. */
const Basis = ({ steel }: { steel: SteelTakeoff }) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const rules = steel.claim.unconfirmedRules.map((id) => ruleTitle(steel, id, i18n.language)).join(i18n.language.startsWith("ar") ? "؛ " : "; ");
  const rows = basisRows(steel);
  // results calculated before the parts were kept know only two sums that overlap
  if (!rows)
    return (
      <Typography variant="body2" color="textSecondary">
        {t("bulkUpload.steel.basis.overlap", { measured: fmt(steel.estimated_kg), awaiting: fmt(steel.unconfirmed_kg) })} {rules && t("bulkUpload.steel.basis.rules", { rules })}
      </Typography>
    );
  const shown = roundToTotal(rows.map((r) => r.kg), steel.total_kg);
  return (
    <Box sx={{ maxWidth: 720 }} data-steel-basis>
      <Typography variant="subtitle2" component="h4">
        {t("bulkUpload.steel.basis.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 0.5 }}>
        {t("bulkUpload.steel.basis.once")}
      </Typography>
      <Table size="small">
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={r.key}>
              <TableCell sx={{ px: 0, textAlign: "start" }}>{t(`bulkUpload.steel.basis.${r.key}`)}</TableCell>
              <TableCell sx={{ px: 0, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" }}>{t("bulkUpload.steel.kg", { v: fmt(shown[i]) })}</TableCell>
            </TableRow>
          ))}
          <TableRow sx={{ "& td": { fontWeight: 700, borderBottom: 0 } }}>
            <TableCell sx={{ px: 0, textAlign: "start" }}>
              {t("bulkUpload.steel.step.total")}
              {steel.partial && ` (${t("bulkUpload.steel.partialShort")})`}
            </TableCell>
            <TableCell sx={{ px: 0, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" }}>{t("bulkUpload.steel.kg", { v: fmt(steel.total_kg) })}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      {rules && (
        <Typography variant="body2" color="textSecondary">
          {t("bulkUpload.steel.basis.rules", { rules })}
        </Typography>
      )}
    </Box>
  );
};

/** The last step: the total with its label, where it goes, and everything that is not in it. */
const SteelTotal = ({ steel }: { steel: SteelTakeoff }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { manager } = useBulkUploadContext();
  const shown = useMemo(() => shownKg(steel), [steel]);
  const dias = Object.entries(steel.by_dia).sort(([a], [b]) => Number(a) - Number(b));
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 2, mb: 2 }}>
        <Box sx={{ marginInlineEnd: "auto" }}>
          <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.steel.total.title")}
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
            <Typography sx={{ fontSize: 34, fontWeight: 700, lineHeight: 1.3, fontVariantNumeric: "tabular-nums" }} data-steel-total>
              {t("bulkUpload.steel.kg", { v: fmt(steel.total_kg) })}
            </Typography>
            <PartialLabel steel={steel} />
          </Box>
          <Typography variant="body2" color="textSecondary">
            {t(`bulkUpload.steel.claim.${claimKey(steel)}`)}
          </Typography>
        </Box>
        <ActionButton variant="outlined" startIcon={<DownloadIcon />} onClick={manager.downloadSteelWorkbook}>
          {t("bulkUpload.steel.total.download")}
        </ActionButton>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 4, mb: 2 }}>
        <Split part={steel.partial} title={t("bulkUpload.steel.total.byElement")} total={steel.total_kg} rows={Object.keys(steel.by_element).map((e) => [t(`bulkUpload.steel.element.${e as SteelElement}`), shown.element(e)])} />
        <Split part={steel.partial} total={steel.total_kg} title={t("bulkUpload.steel.total.byFloor")} rows={Object.entries(steel.by_floor).map(([f, kg]) => [floorText(f, t), kg])} />
        <Split part={steel.partial} total={steel.total_kg} title={t("bulkUpload.steel.total.byDia")} rows={dias.map(([d, kg]) => [`Ø${d}`, kg])} />
      </Box>
      <Basis steel={steel} />
      {steel.notIncluded.length > 0 && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5 }}>
          {t(steel.notIncluded.includes("laps") ? "bulkUpload.steel.total.notIncluded" : "bulkUpload.steel.total.notIncludedExtra")}
        </Typography>
      )}

      {steel.open.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t("bulkUpload.steel.total.openTitle")}
          <Box component="ul" sx={{ m: 0, mt: 0.5, paddingInlineStart: 2.5 }}>
            {steel.open.map((o) => (
              <li key={`${o.rule}|${o.element}|${o.what}|${o.reason}`}>
                <Typography variant="body2">
                  {t(`bulkUpload.steel.element.${o.element}`)} · {t(`bulkUpload.steel.role.${o.what.replace(" ", "_")}` as never)} × {o.count}: {reasonText(o.reason, t)}
                </Typography>
              </li>
            ))}
          </Box>
        </Alert>
      )}
      {(steel.remarks.length > 0 || steel.unread.length > 0) && (
        <Alert severity="info" sx={{ mt: 2 }}>
          <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.5 }}>
            {steel.remarks.map((r) => (
              <li key={r}>
                <Typography variant="body2">{remarkText(r, t)}</Typography>
              </li>
            ))}
            {steel.unread.map((u, i) => (
              <li key={i}>
                <Typography variant="body2" dir="auto">{`${u.where}, ${u.what}: ${u.reason}`}</Typography>
              </li>
            ))}
          </Box>
        </Alert>
      )}
      {steel.ai && (
        <Typography variant="caption" color="textSecondary" component="p" sx={{ mt: 2 }}>
          {t("bulkUpload.steel.total.ai", { applied: steel.ai.applied, refused: steel.ai.refused.length })}
        </Typography>
      )}
    </Paper>
  );
};

export default SteelTotal;
