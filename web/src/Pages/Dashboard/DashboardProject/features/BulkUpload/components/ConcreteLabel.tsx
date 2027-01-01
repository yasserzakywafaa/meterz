import { Chip } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import { takeoffConfidence, takeoffFacts } from "../PdfReviewStep/reviewSummary";
import { concreteState } from "../resultFacts";
import { useListFormat } from "src/shared/hooks/useListFormat";
import { wrappingChip } from "../PdfReviewStep/steel/PartialLabel";

/** Beside every concrete total: what is missing from it, and whether it is sure enough to rely on. */
const ConcreteLabel = () => {
  const { t } = useTranslation("dashboard");
  const list = useListFormat();
  const { aggregatedResult: result, pdfTakeoff } = useBulkUploadContext().store.state;
  const state = useMemo(
    () => result && concreteState(result, pdfTakeoff, !!pdfTakeoff && takeoffConfidence(takeoffFacts(pdfTakeoff)).level === "low"),
    [result, pdfTakeoff],
  );
  if (!result || !state) return null;
  const { partial, missing, unread, low } = state;
  const what = list(missing.map((g) => t(`bulkUpload.review.group.${g}`)));
  const text = !partial
    ? t("bulkUpload.review.level.low")
    : !result.totalConcrete.volume_m3
      ? t("bulkUpload.concrete.none", { what: what || t("bulkUpload.concrete.parts", { count: unread }) })
      : t(low ? "bulkUpload.concrete.partialLow" : "bulkUpload.concrete.partial", { what: what || t("bulkUpload.concrete.parts", { count: unread }) });
  return <Chip color="warning" size="small" label={text} sx={wrappingChip} data-concrete-label />;
};

export default ConcreteLabel;
