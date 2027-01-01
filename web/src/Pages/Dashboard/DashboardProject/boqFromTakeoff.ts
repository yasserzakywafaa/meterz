import type { BoqDocument } from "src/shared/types/boq";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";

/** What a project keeps of a takeoff. */
export const boqFromTakeoff = ({ mergedBoq, totalConcrete, totalSteel, fileResults, corrections }: AggregatedBoqResult): BoqDocument => ({
  items: mergedBoq.items,
  qtoSummary: {
    concrete: { volume_m3: totalConcrete.volume_m3, weight_tonnes: totalConcrete.weight_tonnes, area_m2: totalConcrete.area_m2 },
    steel: { length_m: totalSteel.length_m, weight_tonnes: totalSteel.weight_tonnes },
  },
  processedAt: new Date().toISOString(),
  sourceFiles: fileResults.map((f) => f.fileName),
  ...(corrections?.length ? { corrections } : {}),
});
