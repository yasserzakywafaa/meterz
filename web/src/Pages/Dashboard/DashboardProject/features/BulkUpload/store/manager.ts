import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import {
  AggregatedBoqResult,
  FileUploadStatus,
  LayerMapping,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_COUNT,
  PrescanResponse,
  QtoOverrides,
  StagedFile,
} from "src/shared/types/bulkUpload";
import {
  PdfTakeoffBlock,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
  PdfTakeoffResponse,
  previewKey,
  QtoJobView,
} from "src/shared/types/pdfTakeoff";
import { useRef } from "react";
import { BulkUploadStore } from "./store";
import { trackEvent } from "src/shared/utils/ga4";

const isPdf = (name: string) => name.toLowerCase().endsWith(".pdf");
const isCad = (name: string) => /\.(dwg|dxf|zip|rvt|ifc)$/i.test(name);
/** BIM models: no layers to map, read directly. */
const isModel = (name: string) => /\.(rvt|ifc)$/i.test(name);

export interface BulkUploadManager {
  // File handling
  handleFilesSelected: (files: FileList | File[]) => void;
  validateFile: (file: File) => { valid: boolean; error?: string };
  // Pre-scan (layer mapping step)
  handlePrescan: () => Promise<void>;
  // Processing (with optional layer mapping overrides)
  startBulkProcessing: () => Promise<void>;
  startBulkProcessingWithMapping: (
    mapping: LayerMapping,
    enableTextMining: boolean,
  ) => Promise<AggregatedBoqResult | null>;
  /**
   * One click: DWG/DXF files are pre-scanned and measured straight away with the
   * auto-detected layer mapping. Opens the layer table instead when asked to
   * (`checkLayers`) or when no concrete or steel layer was detected. Resolves with
   * the result when the BOQ was measured, else null (layer table, PDF or ZIP flow).
   */
  makeBoq: (opts?: { checkLayers?: boolean }) => Promise<AggregatedBoqResult | null>;
  startZipProcessing: (zipFile: File) => Promise<void>;
  // PDF + AI takeoff
  startPdfTakeoff: () => Promise<void>;
  resumePdfTakeoff: (projectId?: string) => Promise<void>;
  stopPdfPolling: () => void;
  recomputePdfTakeoff: (block?: PdfTakeoffBlock) => Promise<void>;
  /** Apply an edit to the reviewed takeoff and recalculate straight away. */
  editPdfAndRecompute: (update: (block: PdfTakeoffBlock) => PdfTakeoffBlock) => Promise<void>;
  confirmPdfReview: () => Promise<void>;
  // Save to project
  /** Saves the result (default: the one in the store) as the project BOQ; true when saved. */
  handleSaveToProject: (projectId: string, result?: AggregatedBoqResult) => Promise<boolean>;
  // Utilities
  formatFileSize: (bytes: number) => string;
}

// Generate unique ID
const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

export const useBulkUploadManager = (
  store: BulkUploadStore,
): BulkUploadManager => {
  // Validate a single file
  const validateFile = (file: File): { valid: boolean; error?: string } => {
    const ext = file.name.toLowerCase().split(".").pop();
    const validExtensions = ["dwg", "dxf", "zip", "pdf", "rvt", "ifc"];

    if (!ext || !validExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Invalid file type: .${ext}. Accepted: .dwg, .dxf, .zip, .pdf, .rvt, .ifc`,
      };
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File too large: ${formatFileSize(file.size)}. Max: 50MB`,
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
        content: "No valid DWG/DXF/PDF/RVT/IFC files selected",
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
    if (currentCount + dwgFiles.length > MAX_FILES_COUNT) {
      Notify({
        content: `Maximum ${MAX_FILES_COUNT} files allowed. You have ${currentCount} files staged.`,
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

  // Pre-scan staged files and build the default mapping from auto-detection.
  // Stores both; returns null when the pre-scan failed.
  const prescan = async (): Promise<
    { data: PrescanResponse; mapping: LayerMapping } | null
  > => {
    const { stagedFiles } = store.state;
    store.setIsProcessing(true);

    const formDataBody = new FormData();
    stagedFiles.forEach((sf) => {
      formDataBody.append("dwgFiles", sf.file);
    });

    try {
      const response = await axios.post<PrescanResponse>(
        END_POINTS.DASHBOARD.QTO.PRE_SCAN,
        formDataBody,
        { headers: { "Content-Type": "multipart/form-data" } },
      );

      // Build default mapping pre-filled with auto-detected values
      const defaultMapping: LayerMapping = {};
      for (const layer of response.data.layers) {
        defaultMapping[layer.name] = {
          material: layer.autoDetected === "unknown" ? "ignore" : layer.autoDetected,
          thicknessMm: layer.thicknessHint ?? undefined,
          diameterMm: layer.diameterHint ?? undefined,
        };
      }

      store.setPrescanResult(response.data);
      store.setLayerMapping(defaultMapping);
      return { data: response.data, mapping: defaultMapping };
    } catch (error) {
      console.error("Pre-scan error:", error);
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : "Pre-scan failed — check file format",
        type: ToastTypes.Error,
      });
      return null;
    } finally {
      store.setIsProcessing(false);
    }
  };

  // Pre-scan staged files, then open the layer mapping step
  const handlePrescan = async (): Promise<void> => {
    const { stagedFiles } = store.state;

    if (stagedFiles.length === 0) {
      Notify({ content: "No files to scan", type: ToastTypes.Error });
      return;
    }

    // ZIP files skip the layer mapping step (can't pre-scan easily)
    if (stagedFiles.length === 1 && stagedFiles[0].name.toLowerCase().endsWith(".zip")) {
      await startZipProcessing(stagedFiles[0].file);
      return;
    }

    if (await prescan()) store.setCurrentStep("map-layers");
  };

  // Run full QTO with user-confirmed layer mapping
  const startBulkProcessingWithMapping = async (
    mapping: LayerMapping,
    enableTextMining: boolean,
  ): Promise<AggregatedBoqResult | null> => {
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

    // Build override maps from the layer mapping
    const thicknessMap: Record<string, number> = {};
    const diameterMap: Record<string, number> = {};
    for (const [layerName, entry] of Object.entries(mapping)) {
      if (entry.thicknessMm != null) thicknessMap[layerName] = entry.thicknessMm;
      if (entry.diameterMm != null) diameterMap[layerName] = entry.diameterMm;
    }

    // Include project-level steel uplift factors if configured
    const upliftMap = buildUpliftMap();

    const overrides: QtoOverrides = {
      layerMap: mapping,
      thicknessMap,
      diameterMap,
      ...(upliftMap ? { upliftMap } : {}),
      enableTextMining,
    };
    formDataBody.append("overrides", JSON.stringify(overrides));

    try {
      const response = await axios.post<AggregatedBoqResult>(
        END_POINTS.DASHBOARD.QTO.BULK_UPLOAD,
        formDataBody,
        { headers: { "Content-Type": "multipart/form-data" } },
      );

      processResult(response.data);
      store.setCurrentStep("results");
      return response.data;
    } catch (error) {
      console.error("Bulk upload error:", error);
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : error instanceof Error
              ? error.message
              : "Failed to process files",
        type: ToastTypes.Error,
      });
      return null;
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

  // Store a PDF takeoff response; preview images are moved out of the drafts so
  // they are not re-uploaded on every recompute.
  const applyPdfTakeoffResponse = (data: PdfTakeoffResponse, keepPreviews = false) => {
    const previews: Record<string, string> = keepPreviews ? { ...store.state.pdfPreviews } : {};
    const files = (data.pdfTakeoff?.files || []).map((f) => ({
      ...f,
      draft: {
        ...f.draft,
        pages: f.draft.pages.map((p) => {
          if (p.previewImage) previews[previewKey(f.fileName, p.pageIndex)] = p.previewImage;
          const { previewImage, ...rest } = p;
          return rest;
        }),
      },
    }));
    const { pdfTakeoff, ...aggregated } = data;
    store.setPdfPreviews(previews);
    store.setPdfTakeoff(pdfTakeoff ? { ...pdfTakeoff, files } : null);
    store.setPdfDirty(false);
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

  const stopPdfPolling = () => {
    pollToken.current++;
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

  const failPdfJob = (idsByName: Map<string, string>, message: string) => {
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
        const res = await axios.get<{ job: QtoJobView }>(END_POINTS.DASHBOARD.QTO.JOB(jobId));
        job = res.data.job;
        networkErrors = 0;
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          failPdfJob(idsByName, errorMessage(error, "The takeoff job was not found"));
          return;
        }
        if (++networkErrors >= 5) {
          failPdfJob(idsByName, "Lost contact with the server. Reload the page to see the takeoff's progress.");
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
        const res = await axios.get<PdfTakeoffResponse>(END_POINTS.DASHBOARD.QTO.JOB_RESULT(jobId));
        if (token !== pollToken.current) return;
        applyPdfTakeoffResponse(res.data);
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
        failPdfJob(idsByName, errorMessage(error, "Could not load the takeoff result"));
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
      const response = await axios.post<{ job: QtoJobView }>(END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF, body, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => {
          const pct = e.total ? Math.round((UPLOAD_SHARE * e.loaded) / e.total) : 0;
          stagedFiles.forEach((f) => store.updateFileProgress(f.id, pct, "Uploading"));
        },
      });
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

  /** On opening the QTO tab: resume the user's running takeoff for this project, if any. */
  const resumePdfTakeoff = async (projectId?: string): Promise<void> => {
    if (store.state.isProcessing) return;
    try {
      const res = await axios.get<{ job: QtoJobView | null }>(END_POINTS.DASHBOARD.QTO.JOBS_ACTIVE, {
        params: projectId ? { projectId } : undefined,
      });
      if (res.data.job) await followJob(res.data.job);
    } catch {
      /* nothing to resume */
    }
  };

  // Recompute quantities from the reviewed drafts (no AI call)
  const recomputePdfTakeoff = async (edited?: PdfTakeoffBlock): Promise<void> => {
    const block = edited ?? store.state.pdfTakeoff;
    if (!block) return;
    store.setIsProcessing(true);
    const drafts: PdfTakeoffDraft[] = block.files.map((f) => f.draft);
    const body = new FormData();
    body.append("drafts", JSON.stringify(drafts));
    appendTenderMetadata(body);
    body.append("options", JSON.stringify(pdfOptions()));
    try {
      const response = await axios.post<PdfTakeoffResponse>(
        END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF_RECOMPUTE,
        body,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      applyPdfTakeoffResponse(response.data, true);
    } catch (error) {
      console.error("PDF takeoff recompute error:", error);
      Notify({ content: errorMessage(error, "Recalculation failed"), type: ToastTypes.Error });
    } finally {
      store.setIsProcessing(false);
    }
  };

  const editPdfAndRecompute = async (update: (block: PdfTakeoffBlock) => PdfTakeoffBlock): Promise<void> => {
    const block = store.state.pdfTakeoff;
    if (!block) return;
    const next = update(block);
    store.setPdfTakeoff(next);
    store.setPdfDirty(true);
    await recomputePdfTakeoff(next);
  };

  // Accept the reviewed takeoff and show the BOQ results
  const confirmPdfReview = async (): Promise<void> => {
    if (store.state.pdfDirty) await recomputePdfTakeoff();
    store.setCurrentStep("results");
  };

  // Start bulk processing — triggers pre-scan (layer mapping step) first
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

    // BIM models only (.rvt / .ifc): nothing to map, take them off directly
    if (stagedFiles.every((f) => isModel(f.name))) {
      await startBulkProcessingWithMapping({}, false);
      return;
    }

    // Trigger pre-scan → navigates to layer mapping step on success
    await handlePrescan();
  };

  // Start ZIP processing
  const startZipProcessing = async (zipFile: File): Promise<void> => {
    const { formData } = store.state;

    store.setIsProcessing(true);
    store.setAggregatedResult(null);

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
        END_POINTS.DASHBOARD.QTO.PROCESS_ZIP,
        formDataBody,
        {
          headers: { "Content-Type": "multipart/form-data" },
        },
      );

      processResult(response.data);
    } catch (error) {
      console.error("ZIP upload error:", error);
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

  const handleSaveToProject = async (
    projectId: string,
    resultOverride?: AggregatedBoqResult,
  ): Promise<boolean> => {
    const result = resultOverride ?? store.state.aggregatedResult;
    if (!result?.mergedBoq?.items?.length) {
      Notify({
        content: "No BOQ data to save. Process files first.",
        type: ToastTypes.Error,
      });
      return false;
    }
    try {
      await axios.put(
        END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(projectId),
        {
          boq: {
            items: result.mergedBoq.items,
            qtoSummary: {
              concrete: {
                volume_m3: result.totalConcrete.volume_m3,
                weight_tonnes: result.totalConcrete.weight_tonnes,
                area_m2: result.totalConcrete.area_m2,
              },
              steel: {
                length_m: result.totalSteel.length_m,
                weight_tonnes: result.totalSteel.weight_tonnes,
              },
            },
            processedAt: new Date().toISOString(),
            sourceFiles: result.fileResults.map((f) => f.fileName),
          },
        },
      );
      Notify({
        content: "BOQ saved to project successfully",
        type: ToastTypes.Success,
      });
      return true;
    } catch (error) {
      console.error("Save BOQ to project failed:", error);
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : "Failed to save BOQ to project",
        type: ToastTypes.Error,
      });
      return false;
    }
  };

  const makeBoq = async (
    opts: { checkLayers?: boolean } = {},
  ): Promise<AggregatedBoqResult | null> => {
    const { stagedFiles } = store.state;
    if (stagedFiles.length === 0) {
      Notify({ content: "No files to process", type: ToastTypes.Error });
      return null;
    }
    const isZip =
      stagedFiles.length === 1 && stagedFiles[0].name.toLowerCase().endsWith(".zip");
    if (isZip || stagedFiles.every((f) => isPdf(f.name))) {
      await startBulkProcessing();
      return null;
    }

    const scanned = await prescan();
    if (!scanned) return null;
    const materials = Object.values(scanned.mapping).map((m) => m.material);
    const hasMaterial = materials.includes("concrete") || materials.includes("steel");
    if (opts.checkLayers || !hasMaterial) {
      if (!hasMaterial) {
        Notify({
          content: "No concrete or steel layer was recognised. Please choose the layers once.",
          type: ToastTypes.Warning,
        });
      }
      store.setCurrentStep("map-layers");
      return null;
    }
    return startBulkProcessingWithMapping(scanned.mapping, store.state.enableTextMining);
  };

  return {
    makeBoq,
    handleFilesSelected,
    validateFile,
    handlePrescan,
    startBulkProcessing,
    startBulkProcessingWithMapping,
    startZipProcessing,
    startPdfTakeoff,
    resumePdfTakeoff,
    stopPdfPolling,
    recomputePdfTakeoff,
    editPdfAndRecompute,
    confirmPdfReview,
    handleSaveToProject,
    formatFileSize,
  };
};
