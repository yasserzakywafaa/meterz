import { Box, Link, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelTakeoff } from "src/shared/types/steel";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { basisRows } from "../../resultFacts";
import { useBulkUploadContext } from "../../store/Provider";
import { ruleTitle } from "./steelText";

/** What the total rests on: every kilogram is in exactly one row, and the rows add up to the total. */
const Basis = ({ steel }: { steel: SteelTakeoff }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const rows = basisRows(steel);
  // results calculated before the parts were kept know only two sums that overlap
  if (!rows)
    return (
      <Typography variant="body2" color="textSecondary">
        {t("bulkUpload.steel.basis.overlap", { measured: fmt(steel.estimated_kg), awaiting: fmt(steel.unconfirmed_kg) })}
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
    </Box>
  );
};

/** The rules behind this steel that Meterz has not confirmed yet, and how much of the total each covers. */
const Verifying = ({ steel }: { steel: SteelTakeoff }) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { steelRulesPath } = useBulkUploadContext().connection;
  const rules = steel.rulesUsed.filter((r) => !r.confirmed).sort((a, b) => b.kg - a.kg);
  if (!rules.length) return null;
  const shown = roundToTotal(rules.map((r) => r.kg), steel.unconfirmed_kg);
  return (
    <Box sx={{ maxWidth: 720 }} data-rules-verifying={rules.length}>
      <Typography variant="subtitle2" component="h5">
        {t("bulkUpload.quantities.rulesTitle")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 0.5 }}>
        {t("bulkUpload.quantities.rulesText")}
      </Typography>
      <Table size="small">
        <TableBody>
          {rules.map((r, i) => (
            <TableRow key={r.id}>
              <TableCell sx={{ px: 0, textAlign: "start" }}>
                {steelRulesPath ? (
                  <Link href={`${steelRulesPath}?rule=${r.id}`} target="_blank">
                    {ruleTitle(steel, r.id, i18n.language)}
                  </Link>
                ) : (
                  ruleTitle(steel, r.id, i18n.language)
                )}
              </TableCell>
              <TableCell sx={{ px: 0, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" }}>{t("bulkUpload.steel.kg", { v: fmt(shown[i]) })}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
};

/** How the steel total came about. */
const SteelBasis = ({ steel }: { steel: SteelTakeoff }) => {
  const { t } = useTranslation("dashboard");
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2, mb: 2 }}>
      <Typography variant="h6" component="h4" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.review.steel")}
      </Typography>
      <Basis steel={steel} />
      <Verifying steel={steel} />
      {steel.ai && (
        <Typography variant="caption" color="textSecondary" component="p">
          {t("bulkUpload.steel.total.ai", { applied: steel.ai.applied, refused: steel.ai.refused.length })}
        </Typography>
      )}
    </Box>
  );
};

export default SteelBasis;
