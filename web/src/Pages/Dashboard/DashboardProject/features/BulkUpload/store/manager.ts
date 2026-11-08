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
  PdfTakeoffDraft,
  PdfTakeoffOptions,
  PdfTakeoffResponse,
  previewKey,
} from "src/shared/types/pdfTakeoff";
import { BulkUploadStore } from "./store";
import { trackEvent } from "src/shared/utils/ga4";

const isPdf = (name: string) => name.toLowerCase().endsWith(".pdf");
const isCad = (name: string) => /\.(dwg|dxf|zip)$/i.test(name);

export interface BulkUploadManager {
  // File handling
  handleFilesSelected: (files: FileList | File[]) => void;
  validateFile: (file: File) => { valid: boolean; error?: string };
  // Pre-scan (layer mapping step)
  handlePrescan: () => Promise<void>;
  // Processing (with optional layer mapping overrides)
  startBulkProcessing: () => Promise<void>;
  startBulkProcessingWithMapping: (mapping: LayerMapping, enableTextMining: boolean) => Promise<void>;
  startZipProcessing: (zipFile: File) => Promise<void>;
  // PDF + AI takeoff
  startPdfTakeoff: () => Promise<void>;
  recomputePdfTakeoff: () => Promise<void>;
  confirmPdfReview: () => Promise<void>;
  // Save to project
  handleSaveToProject: (projectId: string) => Promise<void>;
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
    const validExtensions = ["dwg", "dxf", "zip", "pdf"];

    if (!ext || !validExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Invalid file type: .${ext}. Accepted: .dwg, .dxf, .zip, .pdf`,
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
        content: "No valid DWG/DXF/PDF files selected",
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
          "PDF drawings and DWG/DXF files are processed separately. Clear the staged files to switch type.",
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

  // Pre-scan staged files to extract layer info for the mapping step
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
      store.setCurrentStep("map-layers");
    } catch (error) {
      console.error("Pre-scan error:", error);
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : "Pre-scan failed — check file format",
        type: ToastTypes.Error,
      });
    } finally {
      store.setIsProcessing(false);
    }
  };

  // Run full QTO with user-confirmed layer mapping
  const startBulkProcessingWithMapping = async (
    mapping: LayerMapping,
    enableTextMining: boolean,
  ): Promise<void> => {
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

  // Run AI takeoff on staged PDF drawings -> review step
  const startPdfTakeoff = async (): Promise<void> => {
    const { stagedFiles } = store.state;
    store.setIsProcessing(true);
    store.setAggregatedResult(null);
    stagedFiles.forEach((f) => store.updateFileStatus(f.id, FileUploadStatus.UPLOADING));

    const body = new FormData();
    stagedFiles.forEach((sf) => body.append("pdfFiles", sf.file));
    appendTenderMetadata(body);
    body.append("options", JSON.stringify(pdfOptions()));

    try {
      const response = await axios.post<PdfTakeoffResponse>(END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF, body, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 15 * 60 * 1000, // AI reads every sheet; large sets take minutes
      });
      applyPdfTakeoffResponse(response.data);
      const anySuccess = response.data.fileResults.some((f) => f.qtoResult.success);
      if (anySuccess) {
        store.setCurrentStep("review-pdf");
      } else {
        Notify({
          content: response.data.fileResults[0]?.qtoResult.error || "AI takeoff failed for all files",
          type: ToastTypes.Error,
        });
      }
    } catch (error) {
      console.error("PDF takeoff error:", error);
      stagedFiles.forEach((f) => store.updateFileError(f.id, "AI takeoff failed"));
      Notify({ content: errorMessage(error, "AI takeoff failed"), type: ToastTypes.Error });
    } finally {
      store.setIsProcessing(false);
    }
  };

  // Recompute quantities from the reviewed drafts (no AI call)
  const recomputePdfTakeoff = async (): Promise<void> => {
    const block = store.state.pdfTakeoff;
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

  const handleSaveToProject = async (projectId: string): Promise<void> => {
    const result = store.state.aggregatedResult;
    if (!result?.mergedBoq?.items?.length) {
      Notify({
        content: "No BOQ data to save. Process files first.",
        type: ToastTypes.Error,
      });
      return;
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
    } catch (error) {
      console.error("Save BOQ to project failed:", error);
      Notify({
        content:
          axios.isAxiosError(error) && error.response?.data?.message
            ? error.response.data.message
            : "Failed to save BOQ to project",
        type: ToastTypes.Error,
      });
    }
  };

  return {
    handleFilesSelected,
    validateFile,
    handlePrescan,
    startBulkProcessing,
    startBulkProcessingWithMapping,
    startZipProcessing,
    startPdfTakeoff,
    recomputePdfTakeoff,
    confirmPdfReview,
    handleSaveToProject,
    formatFileSize,
  };
};
