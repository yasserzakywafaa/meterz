import i18n from "i18next";
import axios from "src/application/shared/axiosConfig";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import {
  AggregatedBoqResult,
  FileUploadStatus,
  MAX_FILE_SIZE_BYTES,
  QtoOverrides,
  StagedFile,
} from "src/shared/types/bulkUpload";
import {
  PdfTakeoffBlock,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
  PdfTakeoffResponse,
  QtoJobView,
} from "src/shared/types/pdfTakeoff";
import { Correction, CorrectionInput } from "src/shared/types/steel";
import { useRef } from "react";
import { TakeoffConnection } from "./connection";
import { BulkUploadStore } from "./store";
import { trackEvent } from "src/shared/utils/ga4";

const isPdf = (name: string) => name.toLowerCase().endsWith(".pdf");
const isCad = (name: string) => /\.(dwg|dxf|zip|rvt|ifc|xlsx|xlsm|csv)$/i.test(name);
/** Revit / IFC models: large files, read on the server without Revit. */
const isModel = (name: string) => /\.(rvt|ifc)$/i.test(name);
const MAX_MODEL_SIZE_MB = 500;

export interface BulkUploadManager {
  // File handling
  handleFilesSelected: (files: FileList | File[]) => void;
  validateFile: (file: File) => { valid: boolean; error?: string };
  // Processing
  startBulkProcessing: () => Promise<void>;
  startZipProcessing: (zipFile: File) => Promise<void>;
  // PDF + AI takeoff
  startPdfTakeoff: () => Promise<void>;
  resumePdfTakeoff: () => Promise<void>;
  stopPdfPolling: () => void;
  /** Clear everything for a new upload. */
  startOver: () => void;
  /** Record corrections and calculate again with them. True when it worked; otherwise nothing has changed. */
  correct: (changes: CorrectionInput[]) => Promise<boolean>;
  /** Calculate again when the steel rules are not the ones of this result any more (e.g. one was confirmed). */
  followSteelRules: () => Promise<void>;
  confirmPdfReview: () => void;
  /** The steel lines as an Excel file with live formulas. */
  downloadSteelWorkbook: () => Promise<void>;
  // Utilities
  formatFileSize: (bytes: number) => string;
}

// Generate unique ID
const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

export const useBulkUploadManager = (
  store: BulkUploadStore,
  connection: TakeoffConnection,
): BulkUploadManager => {
  const { endpoints: api, limits } = connection;

  // Validate a single file
  const validateFile = (file: File): { valid: boolean; error?: string } => {
    const ext = file.name.toLowerCase().split(".").pop();
    const validExtensions = ["dwg", "dxf", "zip", "pdf", "rvt", "ifc", "xlsx", "xlsm", "csv"];

    if (!ext || !validExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Invalid file type: .${ext}. Accepted: .dwg, .dxf, .zip, .pdf, .rvt, .ifc, and rebar schedules (.xlsx, .csv)`,
      };
    }

    const maxBytes = isModel(file.name) ? MAX_MODEL_SIZE_MB * 1024 * 1024 : MAX_FILE_SIZE_BYTES;
    if (file.size > maxBytes) {
      return {
        valid: false,
        error: `File too large: ${formatFileSize(file.size)}. Max: ${formatFileSize(maxBytes)}`,
      };
    }

    return { valid: true };
  };

  // Format file size for display
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  // Handle files selected via input or drag/drop
  const handleFilesSelected = (files: FileList | File[]) => {
    const fileArray = Array.from(files);

    if (limits.maxTotalMB) {
      const total = [...store.state.stagedFiles, ...fileArray].reduce((sum, f) => sum + f.size, 0);
      if (total > limits.maxTotalMB * 1024 * 1024) {
        Notify({
          content: `Up to ${limits.maxTotalMB} MB in total. These files are ${formatFileSize(total)}.`,
          type: ToastTypes.Error,
        });
        return;
      }
    }

    // Check if it's a ZIP file
    const zipFile = fileArray.find((f) =>
      f.name.toLowerCase().endsWith(".zip"),
    );
    if (zipFile && fileArray.length === 1) {
      // Single ZIP file - will be handled separately
      const validation = validateFile(zipFile);
      if (!validation.valid) {
        Notify({ content: validation.error!, type: ToastTypes.Error });
        return;
      }

      // Add ZIP to staged files
      const stagedFile: StagedFile = {
        id: generateId(),
        file: zipFile,
        name: zipFile.name,
        size: zipFile.size,
        status: FileUploadStatus.PENDING,
        progress: 0,
      };
      store.addFiles([stagedFile]);
      return;
    }

    // Filter out ZIPs if mixed with other files
    const dwgFiles = fileArray.filter(
      (f) => !f.name.toLowerCase().endsWith(".zip"),
    );

    if (dwgFiles.length === 0) {
      Notify({
        content: "No valid drawings, models or rebar schedules selected",
        type: ToastTypes.Error,
      });
      return;
    }

    // PDF drawings and CAD files go through different pipelines; don't mix them.
    const staged = store.state.stagedFiles.map((f) => f.name);
    const all = [...staged, ...dwgFiles.map((f) => f.name)];
    if (all.some(isPdf) && all.some(isCad)) {
      Notify({
        content:
          "PDF drawings and DWG/DXF/BIM files are processed separately. Clear the staged files to switch type.",
        type: ToastTypes.Error,
      });
      return;
    }

    // Check max files limit
    const currentCount = store.state.stagedFiles.length;
    const { maxFiles } = limits;
    if (currentCount + dwgFiles.length > maxFiles) {
      Notify({
        content: `Maximum ${maxFiles} files allowed. You have ${currentCount} files staged.`,
        type: ToastTypes.Error,
      });
      return;
    }

    // Validate and create staged files
    const validFiles: StagedFile[] = [];
    const errors: string[] = [];

    for (const file of dwgFiles) {
      const validation = validateFile(file);
      if (validation.valid) {
        // Check for duplicates
        const isDuplicate = store.state.stagedFiles.some(
          (sf) => sf.name === file.name && sf.size === file.size,
        );
        if (isDuplicate) {
          errors.push(`${file.name}: Already added`);
          continue;
        }

        validFiles.push({
          id: generateId(),
          file,
          name: file.name,
          size: file.size,
          status: FileUploadStatus.PENDING,
          progress: 0,
        });
      } else {
        errors.push(`${file.name}: ${validation.error}`);
      }
    }

    if (validFiles.length > 0) {
      store.addFiles(validFiles);
    }

    if (errors.length > 0) {
      Notify({
        content: `Some files were skipped:\n${errors.slice(0, 3).join("\n")}${errors.length > 3 ? `\n...and ${errors.length - 3} more` : ""}`,
        type: ToastTypes.Warning,
      });
    }
  };

  // Process the aggregated result from the API response
  const processResult = (result: AggregatedBoqResult) => {
    const files = store.state.stagedFiles;
    const successfulFiles = result.fileResults.filter(
      (fileResult) => fileResult.qtoResult.success,
    ).length;
    const failedFiles = result.fileResults.length - successfulFiles;

    // Update each file's status based on the result
    result.fileResults.forEach((fileResult, index) => {
      if (files[index]) {
        if (fileResult.qtoResult.success) {
          store.updateFileResult(files[index].id, fileResult.qtoResult);
        } else {
          store.updateFileError(
            files[index].id,
            fileResult.qtoResult.error || "Processing failed",
          );
        }
      }
    });

    store.setAggregatedResult(result);

    trackEvent("qto_upload", {
      source: "bulk_upload",
      files_total: result.fileResults.length,
      files_success: successfulFiles,
      files_failed: failedFiles,
      boq_items: result.mergedBoq?.items?.length ?? 0,
    });
  };

  /** Drawings and models: the bar follows the upload, then the server reads the files. */
  const showUploadProgress = (e: { loaded: number; total?: number }) => {
    const pct = e.total ? Math.round((100 * e.loaded) / e.total) : 0;
    store.state.stagedFiles.forEach((f) => {
      if (pct >= 100) store.updateFileStatus(f.id, FileUploadStatus.PARSING);
      else store.updateFileProgress(f.id, pct);
    });
  };

  // Run the takeoff: drawings, models and rebar schedules together. Layers are recognised
  // automatically (the AI reads the drawings), so there is no mapping step.
  const runBulkProcessing = async (): Promise<void> => {
    const { stagedFiles, formData } = store.state;

    store.setIsProcessing(true);
    store.setAggregatedResult(null);

    stagedFiles.forEach((f) => {
      store.updateFileStatus(f.id, FileUploadStatus.UPLOADING);
    });

    const formDataBody = new FormData();
    stagedFiles.forEach((sf) => {
      formDataBody.append("dwgFiles", sf.file);
    });

    if (formData.tenderReferenceId)
      formDataBody.append("tenderReferenceId", formData.tenderReferenceId);
    if (formData.submissionDeadline)
      formDataBody.append("submissionDeadline", formData.submissionDeadline);
    if (formData.discipline)
      formDataBody.append("discipline", formData.discipline);

    // Project-level steel uplift factors, if configured
    const upliftMap = buildUpliftMap();

    const overrides: QtoOverrides = {
      ...(upliftMap ? { upliftMap } : {}),
      enableTextMining: true,
    };
    formDataBody.append("overrides", JSON.stringify(overrides));

    try {
      const response = await axios.post<AggregatedBoqResult>(
        api.BULK_UPLOAD,
        formDataBody,
        { headers: { "Content-Type": "multipart/form-data" }, onUploadProgress: showUploadProgress },
      );

      processResult(response.data);
      store.setCurrentStep("review-cad");
    } catch (error) {
      console.error("Bulk upload error:", error);
      store.state.stagedFiles.forEach((f) => store.updateFileStatus(f.id, FileUploadStatus.PENDING));
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : error instanceof Error
              ? error.message
              : "Failed to process files",
        type: ToastTypes.Error,
      });
    } finally {
      store.setIsProcessing(false);
      store.setCurrentFileIndex(null);
    }
  };

  // Project steel uplift factors (percent in settings) -> 0-1 factors
  const buildUpliftMap = (): Record<string, number> | undefined => {
    const upliftFactors = store.state.steelUpliftFactors;
    if (!upliftFactors) return undefined;
    const map = Object.fromEntries(
      Object.entries(upliftFactors)
        .filter(([, v]) => v != null)
        .map(([k, v]) => [k, (v as number) / 100]),
    );
    return Object.keys(map).length ? map : undefined;
  };

  const appendTenderMetadata = (body: FormData) => {
    const { formData } = store.state;
    if (formData.tenderReferenceId) body.append("tenderReferenceId", formData.tenderReferenceId);
    if (formData.submissionDeadline) body.append("submissionDeadline", formData.submissionDeadline);
    if (formData.discipline) body.append("discipline", formData.discipline);
  };

  const errorMessage = (error: unknown, fallback: string) =>
    axios.isAxiosError(error) && error.response?.data?.message
      ? error.response.data.message
      : error instanceof Error
        ? error.message
        : fallback;

  /** Show a PDF takeoff. `first` is the first result of the takeoff: only it has the pictures and what the AI linked. */
  const applyPdfTakeoffResponse = (data: PdfTakeoffResponse, first?: Pick<PdfTakeoffResponse, "steel" | "steelImages">) => {
    // the preview images are not sent back with every calculation
    const files = (data.pdfTakeoff?.files || []).map((f) => ({
      ...f,
      draft: {
        ...f.draft,
        pages: f.draft.pages.map(({ previewImage, ...rest }) => rest),
      },
    }));
    const { pdfTakeoff, steelImages, ...aggregated } = data;
    store.setSteelImages(first?.steelImages ?? steelImages ?? []);
    if (aggregated.steel && first) aggregated.steel = { ...aggregated.steel, ai: first.steel?.ai ?? null };
    store.setPdfTakeoff(pdfTakeoff ? { ...pdfTakeoff, files } : null);
    processResult(aggregated);
  };

  const pdfOptions = (): PdfTakeoffOptions => {
    const upliftMap = buildUpliftMap();
    return upliftMap ? { upliftMap } : {};
  };

  // ── PDF AI takeoff as a background job ─────────────────────────────────
  // The upload returns a job id at once; the job is polled every few seconds
  // for progress and its result is fetched when done. A takeoff takes minutes,
  // longer than the hosting proxy keeps a request open.
  const POLL_MS = 3000;
  const UPLOAD_SHARE = 5; // % of the bar used by the upload itself
  const pollToken = useRef(0);
  /** The takeoff on the screen, so that the server can keep its corrections with it. */
  const shownJob = useRef<string | null>(null);

  const stopPdfPolling = () => {
    pollToken.current++;
  };

  const startOver = () => {
    stopPdfPolling();
    connection.rememberJob(null);
    shownJob.current = null;
    store.reset();
  };

  const showJobProgress = (job: QtoJobView, idsByName: Map<string, string>) => {
    for (const f of job.progress.files) {
      const id = idsByName.get(f.fileName);
      if (id) {
        const pct = Math.round(UPLOAD_SHARE + ((100 - UPLOAD_SHARE) * f.percent) / 100);
        store.updateFileProgress(id, Math.min(99, pct), job.progress.message);
      }
    }
  };

  const failPdfJob = (idsByName: Map<string, string>, message: string, forget = true) => {
    if (forget) connection.rememberJob(null);
    idsByName.forEach((id) => store.updateFileError(id, message));
    Notify({ content: message, type: ToastTypes.Error });
    store.setIsProcessing(false);
  };

  const pollPdfJob = async (jobId: string, idsByName: Map<string, string>): Promise<void> => {
    const token = ++pollToken.current;
    let networkErrors = 0;
    store.setIsProcessing(true);
    while (token === pollToken.current) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (token !== pollToken.current) return;
      let job: QtoJobView;
      try {
        const res = await axios.get<{ job: QtoJobView }>(api.JOB(jobId));
        job = res.data.job;
        networkErrors = 0;
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          failPdfJob(idsByName, errorMessage(error, "The takeoff job was not found"));
          return;
        }
        if (++networkErrors >= 5) {
          failPdfJob(idsByName, "Lost contact with the server. Reload the page to see the takeoff's progress.", false);
          return;
        }
        continue; // transient: try again on the next tick
      }
      if (token !== pollToken.current) return;
      if (job.status === "failed") {
        failPdfJob(idsByName, job.error || "AI takeoff failed");
        return;
      }
      showJobProgress(job, idsByName);
      if (job.status !== "done") continue;

      try {
        const res = await axios.get<PdfTakeoffResponse>(api.JOB_RESULT(jobId));
        if (token !== pollToken.current) return;
        shownJob.current = jobId;
        applyPdfTakeoffResponse(res.data);
        // opened again after a reload: what was corrected since is applied again
        if (job.corrections?.length) {
          const again = await recalculate(res.data.pdfTakeoff, job.corrections);
          if (token !== pollToken.current) return;
          applyPdfTakeoffResponse(again, res.data);
        }
        const anySuccess = res.data.fileResults.some((f) => f.qtoResult.success);
        if (anySuccess) {
          store.setCurrentStep("review-pdf");
        } else {
          Notify({
            content: res.data.fileResults[0]?.qtoResult.error || "AI takeoff failed for all files",
            type: ToastTypes.Error,
          });
        }
      } catch (error) {
        // kept: a reload tries again, and nothing that was corrected is lost
        failPdfJob(idsByName, errorMessage(error, "Could not load the takeoff result"), false);
        return;
      }
      store.setIsProcessing(false);
      return;
    }
  };

  // Run AI takeoff on staged PDF drawings -> review step
  const startPdfTakeoff = async (): Promise<void> => {
    const { stagedFiles, projectId } = store.state;
    store.setIsProcessing(true);
    store.setAggregatedResult(null);
    stagedFiles.forEach((f) => {
      store.updateFileStatus(f.id, FileUploadStatus.UPLOADING);
      store.updateFileProgress(f.id, 0, "Uploading");
    });
    const idsByName = new Map(stagedFiles.map((f) => [f.name, f.id]));

    const body = new FormData();
    stagedFiles.forEach((sf) => body.append("pdfFiles", sf.file));
    appendTenderMetadata(body);
    body.append("options", JSON.stringify(pdfOptions()));
    if (projectId) body.append("projectId", projectId);

    try {
      const response = await axios.post<{ job: QtoJobView }>(api.PDF_TAKEOFF, body, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => {
          const pct = e.total ? Math.round((UPLOAD_SHARE * e.loaded) / e.total) : 0;
          stagedFiles.forEach((f) => store.updateFileProgress(f.id, pct, "Uploading"));
        },
      });
      connection.rememberJob(response.data.job.jobId);
      showJobProgress(response.data.job, idsByName);
      void pollPdfJob(response.data.job.jobId, idsByName);
    } catch (error) {
      // a takeoff is already running for this account: follow that one
      const running = axios.isAxiosError(error) && error.response?.status === 409
        ? (error.response.data?.job as QtoJobView | undefined)
        : undefined;
      if (running) {
        Notify({ content: errorMessage(error, "An AI takeoff is already running"), type: ToastTypes.Info });
        await followJob(running);
        return;
      }
      console.error("PDF takeoff error:", error);
      failPdfJob(idsByName, errorMessage(error, "AI takeoff failed"));
    }
  };

  /** Show a running job's files and poll it (after a reload, or when one is already running). */
  const followJob = async (job: QtoJobView): Promise<void> => {
    const staged = store.state.stagedFiles;
    const byName = new Map(staged.map((f) => [f.name, f.id]));
    const sameFiles = job.fileNames.every((n) => byName.has(n));
    let files = staged;
    if (!sameFiles) {
      files = job.fileNames.map((name) => ({
        id: generateId(),
        file: new File([], name, { type: "application/pdf" }),
        name,
        size: 0,
        status: FileUploadStatus.UPLOADING,
        progress: UPLOAD_SHARE,
        progressMessage: "Resuming AI takeoff…",
      }));
      store.setStagedFiles(files);
    } else {
      files.forEach((f) => store.updateFileStatus(f.id, FileUploadStatus.UPLOADING));
    }
    const idsByName = new Map(files.map((f) => [f.name, f.id]));
    showJobProgress(job, idsByName);
    await pollPdfJob(job.jobId, idsByName);
  };

  /** On opening the page: go on with the takeoff that is running or just finished, if any. */
  const resumePdfTakeoff = async (): Promise<void> => {
    if (store.state.isProcessing) return;
    try {
      const job = await connection.findJob();
      if (job) await followJob(job);
    } catch {
      Notify({ content: "Could not reach the server. Reload the page to pick up your takeoff.", type: ToastTypes.Error });
    }
  };

  const draftsBody = (block: PdfTakeoffBlock, corrections: Correction[] = []): FormData => {
    const drafts: PdfTakeoffDraft[] = block.files.map((f) => ({ ...f.draft, pages: f.draft.pages.map(({ previewImage, ...rest }) => rest) }));
    const body = new FormData();
    body.append("drafts", JSON.stringify(drafts));
    body.append("corrections", JSON.stringify(corrections));
    appendTenderMetadata(body);
    body.append("options", JSON.stringify(pdfOptions()));
    return body;
  };

  const downloadSteelWorkbook = async (): Promise<void> => {
    const block = store.state.pdfTakeoff;
    if (!block) return;
    try {
      const { data } = await axios.post<Blob>(api.STEEL_WORKBOOK, draftsBody(block, store.state.aggregatedResult?.corrections), {
        headers: { "Content-Type": "multipart/form-data" },
        responseType: "blob",
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(data);
      link.download = "steel-takeoff.xlsx";
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      console.error("Steel workbook error:", error);
      Notify({ content: i18n.t("dashboard:bulkUpload.steel.total.downloadFailed"), type: ToastTypes.Error });
      throw error;
    }
  };

  /** The quantities from the drafts, the corrections so far and new ones (no AI call). */
  const recalculate = async (block: PdfTakeoffBlock, corrections?: Correction[], changes: CorrectionInput[] = []): Promise<PdfTakeoffResponse> => {
    const body = draftsBody(block, corrections);
    body.append("changes", JSON.stringify(changes));
    if (shownJob.current) body.append("jobId", shownJob.current);
    const { data } = await axios.post<PdfTakeoffResponse>(api.PDF_TAKEOFF_RECOMPUTE, body, { headers: { "Content-Type": "multipart/form-data" } });
    return data;
  };

  const recalculateShown = async (changes: CorrectionInput[] = []): Promise<boolean> => {
    const { pdfTakeoff, aggregatedResult, steelImages } = store.state;
    if (!pdfTakeoff) return false;
    store.setIsProcessing(true);
    try {
      applyPdfTakeoffResponse(await recalculate(pdfTakeoff, aggregatedResult?.corrections, changes), { steel: aggregatedResult?.steel ?? null, steelImages });
      return true;
    } catch (error) {
      console.error("PDF takeoff recompute error:", error);
      Notify({ content: errorMessage(error, i18n.t("dashboard:bulkUpload.review.recalculateFailed")), type: ToastTypes.Error });
      return false;
    } finally {
      store.setIsProcessing(false);
    }
  };

  const correct = (changes: CorrectionInput[]) => recalculateShown(changes);

  const followSteelRules = async (): Promise<void> => {
    const version = store.state.aggregatedResult?.steel?.rulesVersion;
    if (!version || store.state.isProcessing) return;
    try {
      const { data } = await axios.get<{ version: string }>(api.STEEL_RULES_VERSION);
      if (data.version === version) return;
    } catch {
      return; // asked again when the page is next looked at
    }
    if (await recalculateShown()) Notify({ content: i18n.t("dashboard:bulkUpload.steel.rulesChanged"), type: ToastTypes.Info });
  };

  // Accept the reviewed takeoff and show the BOQ results
  const confirmPdfReview = () => store.setCurrentStep("results");

  // Start processing: PDF → AI takeoff and review; ZIP; everything else in one upload
  const startBulkProcessing = async (): Promise<void> => {
    const { stagedFiles } = store.state;

    if (stagedFiles.length === 0) {
      Notify({ content: "No files to process", type: ToastTypes.Error });
      return;
    }

    // PDF drawings: AI takeoff -> review step (no layer mapping)
    if (stagedFiles.every((f) => isPdf(f.name))) {
      await startPdfTakeoff();
      return;
    }

    // ZIP: skip layer mapping, process directly
    if (
      stagedFiles.length === 1 &&
      stagedFiles[0].name.toLowerCase().endsWith(".zip")
    ) {
      await startZipProcessing(stagedFiles[0].file);
      return;
    }

    await runBulkProcessing();
  };

  // Start ZIP processing
  const startZipProcessing = async (zipFile: File): Promise<void> => {
    const { formData } = store.state;

    store.setIsProcessing(true);
    store.setAggregatedResult(null);
    store.state.stagedFiles.forEach((f) => store.updateFileStatus(f.id, FileUploadStatus.UPLOADING));

    const formDataBody = new FormData();
    formDataBody.append("zipFile", zipFile);

    // Add metadata
    if (formData.tenderReferenceId) {
      formDataBody.append("tenderReferenceId", formData.tenderReferenceId);
    }
    if (formData.submissionDeadline) {
      formDataBody.append("submissionDeadline", formData.submissionDeadline);
    }
    if (formData.discipline) {
      formDataBody.append("discipline", formData.discipline);
    }

    try {
      const response = await axios.post<AggregatedBoqResult>(
        api.PROCESS_ZIP,
        formDataBody,
        {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: showUploadProgress,
        },
      );

      processResult(response.data);
      store.setCurrentStep("review-cad");
    } catch (error) {
      console.error("ZIP upload error:", error);
      store.state.stagedFiles.forEach((f) => store.updateFileStatus(f.id, FileUploadStatus.PENDING));
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : error instanceof Error
              ? error.message
              : "Failed to process ZIP archive",
        type: ToastTypes.Error,
      });
    } finally {
      store.setIsProcessing(false);
      store.setCurrentFileIndex(null);
    }
  };

  return {
    handleFilesSelected,
    validateFile,
    startBulkProcessing,
    startZipProcessing,
    startPdfTakeoff,
    resumePdfTakeoff,
    stopPdfPolling,
    startOver,
    correct,
    followSteelRules,
    confirmPdfReview,
    downloadSteelWorkbook,
    formatFileSize,
  };
};
