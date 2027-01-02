import { useState } from "react";
import { keepPriceCountry, readPriceCountry } from "src/shared/utils/priceCountry";
import { type AggregatedBoqResult, FileUploadStatus, type StagedFile } from "src/shared/types/bulkUpload";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { TakeoffKind, TakeoffProgress } from "./progress";
import { type BulkUploadData, type BulkUploadState, getBulkUploadInitialState, type TakeoffResult, withShown } from "./state";

export interface BulkUploadStore {
  state: BulkUploadState;
  // Files
  addFiles: (files: StagedFile[]) => void;
  removeFile: (fileId: string) => void;
  clearFiles: () => void;
  /** Replace the staged files (files handed over, or a takeoff followed again after a reload). */
  setStagedFiles: (files: StagedFile[] | ((staged: StagedFile[]) => StagedFile[])) => void;
  setFileStatus: (fileIds: string[], status: FileUploadStatus, error?: string) => void;
  // Takeoffs
  setIsProcessing: (isProcessing: boolean) => void;
  setOpening: (opening: boolean) => void;
  setOther: (kind: TakeoffKind, other: { job: QtoJobView; newer: boolean } | null) => void;
  /** Starts, changes or (null) ends the progress of one takeoff. */
  setProgress: (kind: TakeoffKind, change: TakeoffProgress | null | ((progress: TakeoffProgress) => TakeoffProgress)) => void;
  /** The first result is shown; one that comes later waits until the reader looks at it. */
  setResult: (kind: TakeoffKind, result: TakeoffResult) => void;
  setFailed: (kind: TakeoffKind, why: string) => void;
  /** Changes the result on the screen. */
  setAggregatedResult: (result: AggregatedBoqResult) => void;
  show: (kind: TakeoffKind) => void;
  setCountry: (country: string) => void;
  /** Forgets earlier results and failures; the files stay. */
  clearResults: () => void;
  reset: () => void;
}

const useBulkUploadStore = (ownCountry?: string): BulkUploadStore => {
  const [data, setData] = useState<BulkUploadData>(() => getBulkUploadInitialState());
  const change = (fn: (prev: BulkUploadData) => Partial<BulkUploadData>) => setData((prev) => ({ ...prev, ...fn(prev) }));

  return {
    // the country chosen here, else the one of the project, else the one this reader looked at last
    state: withShown({ ...data, country: data.country || ownCountry || readPriceCountry() }),
    addFiles: (files) => change((p) => ({ stagedFiles: [...p.stagedFiles, ...files] })),
    removeFile: (fileId) => change((p) => ({ stagedFiles: p.stagedFiles.filter((f) => f.id !== fileId) })),
    clearFiles: () => change(() => ({ stagedFiles: [] })),
    setStagedFiles: (to) => change((p) => ({ stagedFiles: typeof to === "function" ? to(p.stagedFiles) : to })),
    setFileStatus: (fileIds, status, error) =>
      change((p) => ({ stagedFiles: p.stagedFiles.map((f) => (fileIds.includes(f.id) ? { ...f, status, error } : f)) })),
    setIsProcessing: (isProcessing) => change(() => ({ isProcessing })),
    setOpening: (opening) => change(() => ({ opening })),
    setOther: (kind, other) => change((p) => ({ other: { ...p.other, [kind]: other ?? undefined } })),
    setProgress: (kind, to) =>
      change(({ progress }) => {
        const { [kind]: now, ...others } = progress;
        const next = typeof to === "function" ? now && to(now) : to;
        return { progress: next ? { ...others, [kind]: next } : others };
      }),
    setResult: (kind, result) => change((p) => ({ results: { ...p.results, [kind]: result }, shown: p.shown ?? kind })),
    setFailed: (kind, why) => change((p) => ({ failed: { ...p.failed, [kind]: why } })),
    setAggregatedResult: (aggregatedResult) =>
      change((p) => (p.shown && p.results[p.shown] ? { results: { ...p.results, [p.shown]: { ...p.results[p.shown]!, aggregatedResult } } } : {})),
    show: (shown) => change(() => ({ shown })),
    setCountry: (country) => {
      keepPriceCountry(country);
      change(() => ({ country }));
    },
    clearResults: () => change(() => ({ results: {}, shown: null, failed: {}, other: {} })),
    reset: () => setData((p) => getBulkUploadInitialState(p.country)),
  };
};

export default useBulkUploadStore;
