import type { BoqDocument } from "src/shared/types/boq";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { missingOf } from "./features/BulkUpload/resultFacts";

/** What a project keeps of a takeoff. */
export const boqFromTakeoff = ({ mergedBoq, totalConcrete, totalSteel, fileResults, corrections, basis, prices, ...rest }: AggregatedBoqResult): BoqDocument => ({
  items: mergedBoq.items,
  qtoSummary: {
    concrete: { volume_m3: totalConcrete.volume_m3, weight_tonnes: totalConcrete.weight_tonnes, area_m2: totalConcrete.area_m2 },
    steel: { length_m: totalSteel.length_m, weight_tonnes: totalSteel.weight_tonnes },
  },
  ...(prices ? { prices, currency: prices.currency } : {}),
  processedAt: new Date().toISOString(),
  sourceFiles: fileResults.map((f) => f.fileName),
  missing: missingOf({ mergedBoq, totalConcrete, totalSteel, fileResults, corrections, ...rest }),
  ...(basis ? { basis } : {}),
  ...(corrections?.length ? { corrections } : {}),
});
