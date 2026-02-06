import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import {
  FileUploadStatus,
  LogEntry,
  LogLevel,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_COUNT,
  StagedFile,
  SSEEvent,
} from "src/shared/types/bulkUpload";
import { BulkUploadStore } from "./store";

export interface BulkUploadManager {
  // File handling
  handleFilesSelected: (files: FileList | File[]) => void;
  validateFile: (file: File) => { valid: boolean; error?: string };
  // Processing
  startBulkProcessing: () => Promise<void>;
  startZipProcessing: (zipFile: File) => Promise<void>;
  // Save to project
  handleSaveToProject: (projectId: string) => Promise<void>;
  // Utilities
  formatFileSize: (bytes: number) => string;
}

// Generate unique ID
const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

// Parse log level from message
const parseLogLevel = (message: string): LogLevel => {
  const trimmed = message.trim().toLowerCase();
  if (trimmed.includes("====")) return "header";
  if (trimmed.includes("error") || trimmed.includes("failed")) return "error";
  if (trimmed.includes("success") || trimmed.includes("complete")) return "success";
  if (trimmed.startsWith("debug")) return "debug";
  return "info";
};

export const useBulkUploadManager = (
  store: BulkUploadStore,
): BulkUploadManager => {
  // Validate a single file
  const validateFile = (file: File): { valid: boolean; error?: string } => {
    const ext = file.name.toLowerCase().split(".").pop();
    const validExtensions = ["dwg", "dxf", "zip"];

    if (!ext || !validExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Invalid file type: .${ext}. Accepted: .dwg, .dxf, .zip`,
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
        content: "No valid DWG/DXF files selected",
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

  // Add a log entry
  const addLogEntry = (message: string, fileIndex?: number) => {
    const log: LogEntry = {
      message,
      level: parseLogLevel(message),
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
      fileIndex,
    };
    store.addLog(log);
  };

  // Process SSE events
  const processSSEEvent = (event: SSEEvent) => {
    const files = store.state.stagedFiles;

    switch (event.event) {
      case "file_start":
        store.setCurrentFileIndex(event.fileIndex);
        if (files[event.fileIndex]) {
          store.updateFileStatus(
            files[event.fileIndex].id,
            FileUploadStatus.PARSING,
          );
        }
        addLogEntry(
          `Processing file ${event.fileIndex + 1}/${event.totalFiles}: ${event.fileName}`,
        );
        break;

      case "log":
        addLogEntry(event.message, event.fileIndex);
        break;

      case "file_progress":
        if (files[event.fileIndex]) {
          store.updateFileProgress(files[event.fileIndex].id, event.progress);
        }
        break;

      case "file_complete":
        if (files[event.fileIndex]) {
          store.updateFileResult(files[event.fileIndex].id, event.payload);
        }
        addLogEntry(
          `Completed: ${files[event.fileIndex]?.name || `File ${event.fileIndex + 1}`}`,
        );
        break;

      case "file_error":
        if (files[event.fileIndex]) {
          store.updateFileError(files[event.fileIndex].id, event.error);
        }
        addLogEntry(
          `Error processing ${files[event.fileIndex]?.name || `File ${event.fileIndex + 1}`}: ${event.error}`,
        );
        break;

      case "batch_complete":
        store.setAggregatedResult(event.aggregatedResult);
        addLogEntry(
          `Batch complete: ${event.aggregatedResult.metadata.filesProcessed} files processed`,
        );
        break;
    }
  };

  // Start bulk processing (multiple files)
  const startBulkProcessing = async (): Promise<void> => {
    const { stagedFiles, formData } = store.state;

    if (stagedFiles.length === 0) {
      Notify({ content: "No files to process", type: ToastTypes.Error });
      return;
    }

    // Check if it's a single ZIP file
    if (
      stagedFiles.length === 1 &&
      stagedFiles[0].name.toLowerCase().endsWith(".zip")
    ) {
      await startZipProcessing(stagedFiles[0].file);
      return;
    }

    store.setIsProcessing(true);
    store.clearLogs();
    store.setAggregatedResult(null);

    // Mark all files as uploading
    stagedFiles.forEach((f) => {
      store.updateFileStatus(f.id, FileUploadStatus.UPLOADING);
    });

    const formDataBody = new FormData();
    stagedFiles.forEach((sf) => {
      formDataBody.append("dwgFiles", sf.file);
    });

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
      const response = await fetch(END_POINTS.DASHBOARD.QTO.BULK_UPLOAD, {
        method: "POST",
        body: formDataBody,
        headers: {
          Authorization:
            (axios.defaults.headers.common["Authorization"] as string) || "",
        },
      });

      if (!response.ok) {
        throw new Error(`Upload failed with status ${response.status}`);
      }

      if (!response.body) {
        throw new Error("ReadableStream not supported");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith("data: ")) continue;

          const jsonStr = trimmedLine.substring(6);
          try {
            const eventData = JSON.parse(jsonStr) as SSEEvent;
            processSSEEvent(eventData);
          } catch (e) {
            console.warn("Failed to parse SSE message:", trimmedLine);
          }
        }
      }
    } catch (error) {
      console.error("Bulk upload error:", error);
      Notify({
        content:
          error instanceof Error ? error.message : "Failed to process files",
        type: ToastTypes.Error,
      });
      addLogEntry(
        `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    } finally {
      store.setIsProcessing(false);
      store.setCurrentFileIndex(null);
    }
  };

  // Start ZIP processing
  const startZipProcessing = async (zipFile: File): Promise<void> => {
    const { formData } = store.state;

    store.setIsProcessing(true);
    store.clearLogs();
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
      const response = await fetch(END_POINTS.DASHBOARD.QTO.PROCESS_ZIP, {
        method: "POST",
        body: formDataBody,
        headers: {
          Authorization:
            (axios.defaults.headers.common["Authorization"] as string) || "",
        },
      });

      if (!response.ok) {
        throw new Error(`Upload failed with status ${response.status}`);
      }

      if (!response.body) {
        throw new Error("ReadableStream not supported");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith("data: ")) continue;

          const jsonStr = trimmedLine.substring(6);
          try {
            const eventData = JSON.parse(jsonStr) as SSEEvent;
            processSSEEvent(eventData);
          } catch (e) {
            console.warn("Failed to parse SSE message:", trimmedLine);
          }
        }
      }
    } catch (error) {
      console.error("ZIP upload error:", error);
      Notify({
        content:
          error instanceof Error
            ? error.message
            : "Failed to process ZIP archive",
        type: ToastTypes.Error,
      });
      addLogEntry(
        `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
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
    const formData = store.state.formData;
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
          tenderInfo: {
            referenceId: formData.tenderReferenceId || undefined,
            submissionDeadline: formData.submissionDeadline || undefined,
            discipline: formData.discipline || undefined,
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
    startBulkProcessing,
    startZipProcessing,
    handleSaveToProject,
    formatFileSize,
  };
};
