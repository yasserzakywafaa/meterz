import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { SampleDrawings, SampleList } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import type { PdfTakeoffResponse } from "src/shared/types/pdfTakeoff";

const { SAMPLES, SAMPLE_RESULT, SAMPLE_FILE, SAMPLE_LICENCE } = END_POINTS.DEMO;

/** The sample drawings of the demo. Their takeoff was made in advance: opening one starts nothing. */
export const demoSamples: SampleDrawings = {
  list: async () => (await axios.get<SampleList>(SAMPLES)).data,
  open: async (id) => (await axios.get<PdfTakeoffResponse>(SAMPLE_RESULT(id))).data,
  pdfUrl: SAMPLE_FILE,
  licenceUrl: SAMPLE_LICENCE,
};
