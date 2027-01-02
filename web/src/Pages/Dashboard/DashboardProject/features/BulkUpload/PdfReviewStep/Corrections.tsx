import { Box, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useTranslation } from "react-i18next";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { isolate } from "src/shared/utils/isolate";
import { useBulkUploadContext } from "../store/Provider";
import type { UnitSystem } from "./lengths";
import MissingValues from "./MissingValues";
import CorrectionRecord from "./steel/CorrectionRecord";

/** Feet and inches when every measured view of the drawings uses an imperial scale. */
const imperialScales = (scales: { system?: string | null; mmPerPt: number | null }[]) => {
  const measured = scales.filter((s) => s.mmPerPt);
  return measured.length > 0 && measured.every((s) => s.system === "imperial");
};

const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, py: 1.25, borderTop: "1px solid", borderColor: "divider" } as const;

/**
 * For a reader who knows more than the drawings say: values of the concrete, sections they compared, and the
 * record of what was changed. Bars are corrected in their own row beside the drawing. Nobody has to do any
 * of it: the BOQ stands without it.
 */
const Corrections = () => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();
  const { store, manager } = useBulkUploadContext();
  const { pdfTakeoff, aggregatedResult, isProcessing } = store.state;
  if (!pdfTakeoff) return null;
  const steel = aggregatedResult?.steel;
  const unitSystem: UnitSystem = pdfTakeoff.files.every((f) => imperialScales(f.pageScales)) ? "imperial" : "metric";
  const sections = steel?.allowance?.items.filter((i) => i.check === "sections") ?? [];

  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2.5 }} data-corrections>
      {steel && (
        <Typography variant="body2" color="textSecondary">
          {t("bulkUpload.corrections.bars")}
        </Typography>
      )}
      <MissingValues unitSystem={unitSystem} />
      {sections.map((i) => (
        <Box key={i.ids[0]} sx={row}>
          <Typography variant="body2" sx={{ flex: "1 1 280px" }}>
            {t("bulkUpload.allowance.sections", { sheet: isolate(steel!.lines.find((l) => l.id === i.ids[0])?.sheet ?? "") })}
          </Typography>
          <ActionButton size="small" variant="outlined" disabled={isProcessing} onClick={() => manager.correct([{ kind: "sections", line: i.ids[0] }])}>
            {t("bulkUpload.steel.decide.compared")}
          </ActionButton>
        </Box>
      ))}
      {steel?.compared.map((c) => (
        <Box key={c.id} data-compared={c.sheet} sx={row}>
          <Typography variant="body2" sx={{ flex: "1 1 280px" }}>
            <b>{t("bulkUpload.steel.decide.comparedDone", { sheet: c.sheet })}</b>{" "}
            {t("bulkUpload.steel.record.by", { who: c.by ? isolate(c.by) : t("bulkUpload.steel.record.visitor"), when: when(c.at) })}
          </Typography>
          <ActionButton size="small" disabled={isProcessing} onClick={() => manager.correct([{ kind: "sections_undone", line: c.id }])}>
            {t("bulkUpload.steel.decide.undo")}
          </ActionButton>
        </Box>
      ))}
      <CorrectionRecord corrections={aggregatedResult?.corrections ?? []} />
    </Box>
  );
};

export default Corrections;
