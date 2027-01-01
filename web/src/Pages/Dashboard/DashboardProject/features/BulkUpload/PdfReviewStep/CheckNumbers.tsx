import { Box, Button, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { isolate } from "src/shared/utils/isolate";
import { useBulkUploadContext } from "../store/Provider";
import type { UnitSystem } from "./lengths";
import ReviewNeeds from "./ReviewNeeds";
import CorrectionRecord from "./steel/CorrectionRecord";
import SteelStepNav from "./steel/SteelStepNav";
import SteelStepView from "./steel/SteelStepView";
import SteelTotal from "./steel/SteelTotal";
import type { ReviewView, SteelStep } from "./steel/steelSteps";

/** Where to open the tables: at these lines of a step. */
export interface OpenAt {
  step: SteelStep;
  ids: string[];
}

/** Feet and inches when every measured view of the drawings uses an imperial scale. */
const imperialScales = (scales: { system?: string | null; mmPerPt: number | null }[]) => {
  const measured = scales.filter((s) => s.mmPerPt);
  return measured.length > 0 && measured.every((s) => s.system === "imperial");
};

/**
 * Check or change a number of a PDF takeoff: what the concrete needs from a person, then the steel in five
 * steps (mesh, additional bars, beams, columns and footings, total), each with the numbered drawing beside
 * its table, and what was corrected so far. Nobody has to: the quantities stand without it.
 */
const CheckNumbers = ({ at }: { at: OpenAt | null }) => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();
  const { store, manager } = useBulkUploadContext();
  const { pdfTakeoff, aggregatedResult, isProcessing } = store.state;
  const [view, setView] = useState<ReviewView>(at?.step ?? "mesh");
  const [focus, setFocus] = useState(at?.ids ?? []);
  if (!pdfTakeoff) return null;

  const steel = aggregatedResult?.steel;
  const corrections = aggregatedResult?.corrections ?? [];
  const unitSystem: UnitSystem = pdfTakeoff.files.every((f) => imperialScales(f.pageScales)) ? "imperial" : "metric";

  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2.5 }} data-check-numbers>
      <ReviewNeeds unitSystem={unitSystem} hideWhenEmpty={!!steel} />
      {steel && (
        <div>
          <SteelStepNav
            steel={steel}
            active={view}
            onChange={(v) => {
              setFocus([]);
              setView(v);
            }}
          />
          {view === "total" ? <SteelTotal steel={steel} /> : <SteelStepView key={`${view}|${focus.join()}`} steel={steel} step={view} focus={focus} />}
        </div>
      )}
      {!!steel?.compared.length && (
        <div>
          {steel.compared.map((c) => (
            <Box key={c.id} data-compared={c.sheet} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5 }}>
              <Typography variant="body2">
                <Typography component="span" variant="body2" color="success" sx={{ fontWeight: 600 }}>
                  {t("bulkUpload.steel.decide.comparedDone", { sheet: c.sheet })}
                </Typography>{" "}
                {t("bulkUpload.steel.record.by", { who: c.by ? isolate(c.by) : t("bulkUpload.steel.record.visitor"), when: when(c.at) })}
              </Typography>
              <Button size="small" disabled={isProcessing} onClick={() => manager.correct([{ kind: "sections_undone", line: c.id }])}>
                {t("bulkUpload.steel.decide.undo")}
              </Button>
            </Box>
          ))}
        </div>
      )}
      <CorrectionRecord corrections={corrections} />
    </Box>
  );
};

export default CheckNumbers;
