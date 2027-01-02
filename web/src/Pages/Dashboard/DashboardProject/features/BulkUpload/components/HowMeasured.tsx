import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import ConcreteBasis from "../PdfReviewStep/ConcreteBasis";
import SteelBasis from "../PdfReviewStep/steel/SteelBasis";
import { useBulkUploadContext } from "../store/Provider";
import BimTakeoffPanel from "./BimTakeoffPanel";
import ConfidenceReport from "./ConfidenceReport";
import HybridTakeoffPanel from "./HybridTakeoffPanel";
import OriginalFiles from "./OriginalFiles";
import PerFileTable from "./PerFileTable";

/** How each number came about, for the reader who wants to check: nothing here changes a quantity. */
const HowMeasured = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const { pdfTakeoff } = useBulkUploadContext().store.state;
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1 }}>
      {result.steel && <SteelBasis steel={result.steel} />}
      {pdfTakeoff && <ConcreteBasis />}
      <HybridTakeoffPanel result={result} />
      <BimTakeoffPanel result={result} />
      <ConfidenceReport result={result} />
      {result.fileResults.length > 0 && (
        <div>
          <Typography variant="h6" component="h4" sx={{ fontWeight: 600, mb: 1.5 }}>
            {t("bulkUpload.results.perFileBreakdown")}
          </Typography>
          <PerFileTable result={result} />
        </div>
      )}
      <OriginalFiles />
    </Box>
  );
};

export default HowMeasured;
