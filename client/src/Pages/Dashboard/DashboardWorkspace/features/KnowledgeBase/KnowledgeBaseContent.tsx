import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  LinearProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  AutoFixHigh as AutoFixHighIcon,
  CloudUpload as CloudUploadIcon,
  Delete as DeleteIcon,
  Description as DescriptionIcon,
} from "@mui/icons-material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useCallback, useEffect, useRef, useState } from "react";

import END_POINTS from "src/application/shared/endpoints";
import { KnowledgeDocument } from "src/shared/types/knowledgeBase";
import axios from "src/application/shared/axiosConfig";
import { primaryColor } from "src/application/shared/themes";
import { trackEvent } from "src/shared/utils/ga4";

const ACCEPTED_TYPES = ".xlsx,.xls,.pdf,.csv,.docx";

const FILE_TYPE_LABELS: Record<string, string> = {
  xlsx: "Excel",
  xls: "Excel",
  pdf: "PDF",
  csv: "CSV",
  docx: "Word",
};

const STATUS_COLORS: Record<
  string,
  "default" | "warning" | "success" | "error"
> = {
  uploaded: "default",
  processing: "warning",
  processed: "success",
  error: "error",
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const KnowledgeBaseContent = () => {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await axios.get(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.LIST_DOCUMENTS,
        {
          withCredentials: true,
        },
      );
      setDocuments(res.data.results ?? []);
    } catch (error) {
      console.error("Failed to fetch KB documents:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      await axios.post(END_POINTS.WORKSPACE.KNOWLEDGE_BASE.UPLOAD, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });

      Notify({
        content: "Document uploaded successfully",
        type: ToastTypes.Success,
      });
      trackEvent("kb_document_upload", {
        source: "knowledge_base",
        file_type: file.name.split(".").pop()?.toLowerCase() || "unknown",
        file_size: file.size,
      });
      await fetchDocuments();
    } catch (error: any) {
      const msg = error.response?.data?.message || "Failed to upload document";
      Notify({ content: msg, type: ToastTypes.Error });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleProcess = async (docId: string) => {
    setProcessingIds((prev) => new Set(prev).add(docId));
    try {
      await axios.post(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.PROCESS_DOCUMENT(docId),
        {},
        { withCredentials: true },
      );
      Notify({
        content: "Document processed successfully",
        type: ToastTypes.Success,
      });
      await fetchDocuments();
    } catch (error: any) {
      const msg = error.response?.data?.message || "Failed to process document";
      Notify({ content: msg, type: ToastTypes.Error });
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(docId);
        return next;
      });
    }
  };

  const handleDelete = async (docId: string) => {
    try {
      await axios.delete(
        END_POINTS.WORKSPACE.KNOWLEDGE_BASE.DELETE_DOCUMENT(docId),
        {
          withCredentials: true,
        },
      );
      Notify({ content: "Document deleted", type: ToastTypes.Success });
      setDocuments((prev) => prev.filter((d) => d._id !== docId));
    } catch (error: any) {
      const msg = error.response?.data?.message || "Failed to delete document";
      Notify({ content: msg, type: ToastTypes.Error });
    }
  };

  return (
    <Paper
      sx={{
        p: 2.5,
        mt: 3,
        borderRadius: 2,
        border: "1px solid",
        borderColor: "divider",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <Typography
        variant="h6"
        color="primary"
        gutterBottom
        sx={{
          fontWeight: 600,
          mb: 1
        }}>
        Knowledge Base
      </Typography>
      <Alert severity="info" sx={{ mb: 2 }}>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          Upload previous project files (BOQ spreadsheets, PDFs, reports) to
          build your workspace's knowledge base. AI will extract resource
          prices, BOQ patterns, and project configurations to provide smart
          suggestions for new projects.
        </Typography>
      </Alert>
      {/* Upload area */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          mb: 2,
          flexWrap: "wrap",
        }}
      >
        <Button
          variant="contained"
          startIcon={
            uploading ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              <CloudUploadIcon />
            )
          }
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          sx={{ borderRadius: 1.5 }}
        >
          {uploading ? "Uploading..." : "Upload document"}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          hidden
          onChange={handleUpload}
        />
        <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>
          Supported: XLSX, PDF, CSV, DOCX (max 25 MB)
        </Typography>
      </Box>
      {/* Documents table */}
      {loading ? (
        <LinearProgress sx={{ mb: 2 }} />
      ) : documents.length === 0 ? (
        <Box
          sx={{
            py: 4,
            textAlign: "center",
            border: "2px dashed",
            borderColor: "divider",
            borderRadius: 2,
          }}
        >
          <DescriptionIcon
            sx={{ fontSize: 48, color: "text.disabled", mb: 1 }}
          />
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            No documents yet. Upload your first file to start building the
            knowledge base.
          </Typography>
        </Box>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow
                sx={{
                  bgcolor: primaryColor,
                  "& th": { color: "white", fontWeight: 600 },
                }}
              >
                <TableCell>File</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Size</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="center">Entries</TableCell>
                <TableCell>Uploaded</TableCell>
                <TableCell width={120} align="center">
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {documents.map((doc) => {
                const isProcessing =
                  processingIds.has(doc._id) || doc.status === "processing";
                return (
                  <TableRow key={doc._id} hover>
                    <TableCell>
                      <Box
                        sx={{ display: "flex", alignItems: "center", gap: 1 }}
                      >
                        <DescriptionIcon fontSize="small" color="primary" />
                        <Tooltip title={doc.fileName}>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{ maxWidth: 200 }}
                          >
                            {doc.fileName}
                          </Typography>
                        </Tooltip>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={FILE_TYPE_LABELS[doc.fileType] || doc.fileType}
                        size="small"
                        variant="outlined"
                        sx={{ fontSize: "0.7rem", height: 22 }}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {formatFileSize(doc.fileSize)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={doc.status}
                        size="small"
                        color={STATUS_COLORS[doc.status] || "default"}
                        sx={{
                          fontSize: "0.7rem",
                          height: 22,
                          textTransform: "capitalize",
                        }}
                      />
                      {doc.processingError && (
                        <Tooltip title={doc.processingError}>
                          <Typography
                            variant="caption"
                            color="error"
                            sx={{ ml: 0.5 }}
                          >
                            (hover for details)
                          </Typography>
                        </Tooltip>
                      )}
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {doc.entriesCount ?? "—"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{
                        color: "text.secondary"
                      }}>
                        {new Date(doc.createdAt).toLocaleDateString()}
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: 0.5,
                        }}
                      >
                        {doc.status === "uploaded" || doc.status === "error" ? (
                          <Tooltip title="Process with AI">
                            <span>
                              <IconButton
                                size="small"
                                color="primary"
                                onClick={() => handleProcess(doc._id)}
                                disabled={isProcessing}
                              >
                                {isProcessing ? (
                                  <CircularProgress size={18} />
                                ) : (
                                  <AutoFixHighIcon fontSize="small" />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                        ) : (
                          isProcessing && <CircularProgress size={18} />
                        )}

                        <Tooltip title="Delete">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => handleDelete(doc._id)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Paper>
  );
};

export default KnowledgeBaseContent;
