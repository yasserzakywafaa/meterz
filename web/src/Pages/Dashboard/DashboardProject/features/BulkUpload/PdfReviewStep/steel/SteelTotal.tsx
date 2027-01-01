import { Alert, Box, Paper, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelElement, SteelTakeoff } from "src/shared/types/steel";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import PartialLabel from "./PartialLabel";
import { shownKg } from "./steelSteps";
import { floorText, remarkText } from "./steelText";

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

/** The last step: the total with its label, where it goes, and what the notes say about it. */
const SteelTotal = ({ steel }: { steel: SteelTakeoff }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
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
        </Box>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 4, mb: 2 }}>
        <Split part={steel.partial} title={t("bulkUpload.steel.total.byElement")} total={steel.total_kg} rows={Object.keys(steel.by_element).map((e) => [t(`bulkUpload.steel.element.${e as SteelElement}`), shown.element(e)])} />
        <Split part={steel.partial} total={steel.total_kg} title={t("bulkUpload.steel.total.byFloor")} rows={Object.entries(steel.by_floor).map(([f, kg]) => [floorText(f, t), kg])} />
        <Split part={steel.partial} total={steel.total_kg} title={t("bulkUpload.steel.total.byDia")} rows={dias.map(([d, kg]) => [`Ø${d}`, kg])} />
      </Box>
      {steel.notIncluded.length > 0 && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5 }}>
          {t(steel.notIncluded.includes("laps") ? "bulkUpload.steel.total.notIncluded" : "bulkUpload.steel.total.notIncludedExtra")}
        </Typography>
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
    </Paper>
  );
};

export default SteelTotal;
