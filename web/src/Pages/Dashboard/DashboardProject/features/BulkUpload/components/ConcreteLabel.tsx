import { Chip } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import { takeoffConfidence, takeoffFacts } from "../PdfReviewStep/reviewSummary";
import { concreteState, type ConcreteState } from "../resultFacts";
import { useListFormat } from "src/shared/hooks/useListFormat";
import { wrappingChip } from "../PdfReviewStep/steel/PartialLabel";

/** What is missing from a concrete total, and whether it is sure enough to rely on. */
export const ConcreteChip = ({ state, volume }: { state: ConcreteState | null; volume: number }) => {
  const { t } = useTranslation("dashboard");
  const list = useListFormat();
  if (!state) return null;
  const { partial, missing, unread, low } = state;
  const what = list(missing.map((g) => t(`bulkUpload.review.group.${g}`))) || t("bulkUpload.concrete.parts", { count: unread });
  const text = !partial
    ? t("bulkUpload.review.level.low")
    : !volume
      ? t("bulkUpload.concrete.none", { what })
      : t(low ? "bulkUpload.concrete.partialLow" : "bulkUpload.concrete.partial", { what });
  return <Chip color="warning" size="small" label={text} sx={wrappingChip} data-concrete-label />;
};

/** Beside every concrete total of the takeoff on the page. */
const ConcreteLabel = () => {
  const { aggregatedResult: result, pdfTakeoff } = useBulkUploadContext().store.state;
  const state = useMemo(
    () => result && concreteState(result, pdfTakeoff, !!pdfTakeoff && takeoffConfidence(takeoffFacts(pdfTakeoff)).level === "low"),
    [result, pdfTakeoff],
  );
  return result && <ConcreteChip state={state} volume={result.totalConcrete.volume_m3} />;
};

export default ConcreteLabel;
