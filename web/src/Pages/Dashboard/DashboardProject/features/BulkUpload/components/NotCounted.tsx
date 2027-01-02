import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { TakeoffFacts } from "../PdfReviewStep/reviewSummary";
import AllowanceList from "./AllowanceList";
import AssumedList from "./AssumedList";

/** Concrete that is not in the figure, each with the reason. */
export const missingConcrete = (result: AggregatedBoqResult, facts: TakeoffFacts | null) =>
  facts
    ? ([
        ["height", facts.needsHeight.length],
        ["size", facts.needsSize.length],
        ["outline", facts.notOutlined],
        ["scale", facts.scaleProblems.length],
      ] as const).filter(([, n]) => n > 0)
    : ([["parts", result.hybrid?.missing.length ?? 0]] as const).filter(([, n]) => n > 0);

interface NotCountedProps {
  result: AggregatedBoqResult;
  facts: TakeoffFacts | null;
  /** Shows a line on its drawing. */
  onShow: (id: string) => void;
}

/** Everything that is not in the counted figures, said as facts: assumed by a rule, missing on the drawings, never included. */
const NotCounted = ({ result, facts, onShow }: NotCountedProps) => {
  const { t } = useTranslation("dashboard");
  const { steel, hybrid } = result;
  const concrete = missingConcrete(result, facts);
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 4 }} data-not-counted>
      {!!steel?.assumed_kg && <AssumedList steel={steel} onShow={onShow} />}
      {!!steel?.allowance?.items.length && <AllowanceList steel={steel} onShow={onShow} />}
      {concrete.length > 0 && (
        <div>
          <Typography variant="subtitle1" component="h4" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.notCounted.concrete")}
          </Typography>
          <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.5 }}>
            {concrete.map(([why, count]) => (
              <Typography key={why} component="li" variant="body2">
                {t(`bulkUpload.notCounted.${why}`, { count })}
              </Typography>
            ))}
            {!facts &&
              hybrid?.missing.map((m) => (
                <Typography key={m} component="li" variant="body2" color="textSecondary">
                  <bdi>{m}</bdi>
                </Typography>
              ))}
          </Box>
        </div>
      )}
      {!!steel?.notIncluded.length && (
        <div>
          <Typography variant="subtitle1" component="h4" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.notCounted.never")}
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "75ch" }}>
            {t(steel.notIncluded.includes("laps") ? "bulkUpload.steel.total.notIncluded" : "bulkUpload.steel.total.notIncludedExtra")}
          </Typography>
        </div>
      )}
    </Box>
  );
};

export default NotCounted;
