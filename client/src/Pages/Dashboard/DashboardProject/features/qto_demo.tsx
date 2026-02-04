import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import React, { ChangeEvent, useEffect, useRef, useState } from "react";
import {
  primaryColor,
  primaryColorOpaqueThirty,
} from "src/application/shared/themes";

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import DownloadIcon from "@mui/icons-material/Download";
import END_POINTS from "src/application/shared/endpoints";
import ErrorIcon from "@mui/icons-material/Error";
import InfoIcon from "@mui/icons-material/Info";
import RefreshIcon from "@mui/icons-material/Refresh";
import TerminalIcon from "@mui/icons-material/Terminal";
import axios from "src/application/shared/axiosConfig";

// Types based on the POC response structure
interface QtoSummary {
  concrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2?: number;
  };
  steel: {
    length_m: number;
    weight_tonnes: number;
  };
}

interface BoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

interface QtoResult {
  success: boolean;
  qto: {
    summary: QtoSummary;
  };
  boq: {
    items: BoqItem[];
  };
  error?: string;
}

type LogLevel = "info" | "success" | "error" | "debug" | "header";

interface LogEntry {
  message: string;
  level: LogLevel;
  timestamp: string;
}

const QtoDemo = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<QtoResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const parseLogLevel = (
    message: string
  ): { level: LogLevel; cleanMessage: string } => {
    const trimmed = message.trim();
    if (trimmed.includes("====")) {
      return {
        level: "header",
        cleanMessage: trimmed.replace(/[=!]/g, "").trim(),
      };
    }
    if (
      trimmed.toLowerCase().includes("error") ||
      trimmed.toLowerCase().includes("failed")
    ) {
      return { level: "error", cleanMessage: trimmed };
    }
    if (trimmed.includes("✓") || trimmed.toLowerCase().includes("success")) {
      return { level: "success", cleanMessage: trimmed };
    }
    if (trimmed.startsWith("DEBUG")) {
      return { level: "debug", cleanMessage: trimmed };
    }
    return { level: "info", cleanMessage: trimmed };
  };

  const addLog = (message: string) => {
    if (!message) return;

    // Split by newline in case server sends multiple lines in one message
    const lines = message.split("\n");

    lines.forEach((line) => {
      const trimmedLine = line.trim();
      if (
        !trimmedLine ||
        trimmedLine.includes("QTO_JSON_START") ||
        trimmedLine.includes("QTO_JSON_END")
      ) {
        return;
      }

      const { level, cleanMessage } = parseLogLevel(trimmedLine);
      if (!cleanMessage) return;

      const newEntry: LogEntry = {
        message: cleanMessage,
        level,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }),
      };
      setLogs((prev) => [...prev, newEntry]);
    });
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      validateAndSetFile(event.target.files[0]);
    }
  };

  const validateAndSetFile = (selectedFile: File) => {
    const ext = selectedFile.name.toLowerCase().split(".").pop();
    if (ext !== "dwg" && ext !== "dxf") {
      setError("Please upload a .dwg or .dxf file");
      return;
    }

    if (selectedFile.size > 50 * 1024 * 1024) {
      setError("File size must be less than 50MB");
      return;
    }

    setError(null);
    handleUpload(selectedFile);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async (fileToUpload: File) => {
    setLoading(true);
    setError(null);
    setLogs([]); // Clear previous logs

    const formData = new FormData();
    formData.append("dwgFile", fileToUpload);

    try {
      const response = await fetch(END_POINTS.DASHBOARD.QTO_DEMO.UPLOAD, {
        method: "POST",
        body: formData,
        headers: {
          Authorization:
            (axios.defaults.headers.common["Authorization"] as string) || "",
        },
      });

      if (!response.ok) {
        // Handle non-200 responses (e.g. 400 Bad Request if no file)
        let errorMessage = "Upload failed";
        try {
          const errorJson = await response.json();
          errorMessage = errorJson.message || errorJson.error || errorMessage;
        } catch (e) {
          errorMessage = `Upload failed with status ${response.status}`;
        }
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error("ReadableStream not supported in this browser.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        // Keep the last part in buffer if it's incomplete
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith("data: ")) continue;

          const jsonStr = trimmedLine.substring(6); // Remove "data: "
          try {
            const eventData = JSON.parse(jsonStr);

            if (eventData.event === "log") {
              addLog(eventData.message);
            } else if (eventData.event === "payload") {
              setResults(eventData.payload);
              setLoading(false);
              return; // Done
            } else if (eventData.event === "error") {
              throw new Error(eventData.message);
            }
          } catch (e) {
            console.warn("Failed to parse SSE message:", trimmedLine, e);
          }
        }
      }
    } catch (err: any) {
      console.error(err);
      setError(
        err.message || "Connection error. Make sure the API server is running."
      );
      setLoading(false);
    }
  };

  const handleReset = () => {
    setResults(null);
    setError(null);
    setLogs([]);
  };

  const handleDownload = () => {
    if (!results) return;
    const dataStr = JSON.stringify(results, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qto-results-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderLogs = () => {
    if (logs.length === 0) return null;

    const getLogStyles = (level: LogLevel) => {
      switch (level) {
        case "header":
          return {
            color: "#60cdff",
            fontWeight: "bold",
            mt: 2,
            mb: 1,
            display: "block",
            borderBottom: "1px solid rgba(255,255,255,0.1)",
            pb: 0.5,
          };
        case "success":
          return {
            color: "#4caf50",
            display: "flex",
            alignItems: "center",
            gap: 1,
          };
        case "error":
          return {
            color: "#f44336",
            display: "flex",
            alignItems: "center",
            gap: 1,
          };
        case "debug":
          return { color: "#858585", fontStyle: "italic", fontSize: "11px" };
        default:
          return {
            color: "#d4d4d4",
            display: "flex",
            alignItems: "center",
            gap: 1,
          };
      }
    };

    const getLogIcon = (level: LogLevel) => {
      const sx = { fontSize: 16 };
      switch (level) {
        case "success":
          return <CheckCircleIcon sx={{ ...sx, color: "#4caf50" }} />;
        case "error":
          return <ErrorIcon sx={{ ...sx, color: "#f44336" }} />;
        case "debug":
          return <TerminalIcon sx={{ ...sx, color: "#858585" }} />;
        case "header":
          return null;
        default:
          return <InfoIcon sx={{ ...sx, color: "#007acc" }} />;
      }
    };

    return (
      <Box
        sx={{
          mt: 3,
          bgcolor: "#1e1e1e",
          borderRadius: 2,
          overflow: "hidden",
          border: `1px solid ${primaryColor}`,
          boxShadow: "0 4px 20px rgba(0,0,0,0.3)",
          width: "100%",
        }}
      >
        <Box
          sx={{
            bgcolor: "#2d2d2d",
            px: 2,
            py: 1,
            display: "flex",
            alignItems: "center",
            gap: 1,
            borderBottom: "1px solid #333",
          }}
        >
          <TerminalIcon sx={{ fontSize: 18, color: "#aaa" }} />
          <Typography
            variant="caption"
            sx={{ color: "#aaa", fontWeight: "bold", letterSpacing: 1 }}
          >
            PROCESSING LOGS
          </Typography>
        </Box>
        <Box
          ref={scrollRef}
          sx={{
            p: 2,
            maxHeight: 350,
            overflowY: "auto",
            fontFamily: "'Fira Code', 'Consolas', monospace",
            fontSize: "13px",
            lineHeight: 1.6,
            "&::-webkit-scrollbar": {
              width: "8px",
            },
            "&::-webkit-scrollbar-track": {
              bg: "transparent",
            },
            "&::-webkit-scrollbar-thumb": {
              bgcolor: "#444",
              borderRadius: "4px",
            },
            "&::-webkit-scrollbar-thumb:hover": {
              bgcolor: "#555",
            },
          }}
        >
          {logs.map((log, i) => (
            <Box key={i} sx={{ mb: 0.5 }}>
              <Typography component="div" sx={getLogStyles(log.level)}>
                {log.level !== "header" && (
                  <Box
                    component="span"
                    sx={{
                      color: "#569cd6",
                      mr: 1.5,
                      fontSize: "11px",
                      opacity: 0.7,
                      userSelect: "none",
                    }}
                  >
                    [{log.timestamp}]
                  </Box>
                )}
                {getLogIcon(log.level)}
                <Box component="span" sx={{ flex: 1 }}>
                  {log.message}
                </Box>
              </Typography>
              {log.level === "header" && (
                <Divider
                  sx={{ my: 1, borderColor: "rgba(255,255,255,0.05)" }}
                />
              )}
            </Box>
          ))}
        </Box>
      </Box>
    );
  };

  if (loading) {
    return (
      <Box
        display="flex"
        flexDirection="column"
        alignItems="center"
        justifyContent="center"
        p={5}
      >
        <CircularProgress size={60} thickness={4} />
        <Typography variant="h6" sx={{ mt: 2, color: "text.secondary" }}>
          Processing your file...
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Extracting quantities and generating BOQ
        </Typography>

        {renderLogs()}
      </Box>
    );
  }

  if (results) {
    return (
      <Box sx={{ animation: "fadeIn 0.5s" }}>
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          mb={3}
        >
          <Typography variant="h5" component="h2" color="primary">
            📊 Quantity Takeoff Results
          </Typography>
          <Box>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={handleDownload}
              sx={{ mr: 1 }}
            >
              Download JSON
            </Button>
            <Button
              variant="contained"
              color="secondary"
              startIcon={<RefreshIcon />}
              onClick={handleReset}
            >
              New File
            </Button>
          </Box>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
            gap: 3,
            mb: 4,
          }}
        >
          <SummaryCard
            title="🏗️ Concrete Volume"
            value={results.qto.summary.concrete.volume_m3}
            unit="m³"
          />
          <SummaryCard
            title="⚖️ Concrete Weight"
            value={results.qto.summary.concrete.weight_tonnes}
            unit="tonnes"
          />
          <SummaryCard
            title="🔩 Steel Weight"
            value={results.qto.summary.steel.weight_tonnes}
            unit="tonnes"
          />
          <SummaryCard
            title="📏 Steel Length"
            value={results.qto.summary.steel.length_m}
            unit="m"
          />
        </Box>

        <Typography variant="h5" component="h2" color="primary" gutterBottom>
          📋 Bill of Quantities (BOQ)
        </Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead sx={{ bgcolor: primaryColorOpaqueThirty }}>
              <TableRow sx={{ bgcolor: primaryColorOpaqueThirty }}>
                <TableCell>
                  <strong>Item No.</strong>
                </TableCell>
                <TableCell>
                  <strong>Description</strong>
                </TableCell>
                <TableCell>
                  <strong>Quantity</strong>
                </TableCell>
                <TableCell>
                  <strong>Unit</strong>
                </TableCell>
                <TableCell>
                  <strong>Notes</strong>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {results.boq.items.map((item, index) => (
                <TableRow key={index} hover>
                  <TableCell>{item.item_no}</TableCell>
                  <TableCell>{item.description}</TableCell>
                  <TableCell>{item.quantity}</TableCell>
                  <TableCell>{item.unit}</TableCell>
                  <TableCell>{item.notes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {renderLogs()}
      </Box>
    );
  }

  return (
    <Box>
      <Paper
        variant="outlined"
        sx={{
          p: 5,
          textAlign: "center",
          borderStyle: "dashed",
          borderWidth: 3,
          borderColor: dragActive ? "primary.main" : "grey.300",
          bgcolor: dragActive ? "action.hover" : "background.paper",
          cursor: "pointer",
          transition: "all 0.3s",
          "&:hover": {
            borderColor: "primary.main",
            bgcolor: "action.hover",
          },
        }}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => document.getElementById("fileInput")?.click()}
      >
        <input
          type="file"
          id="fileInput"
          accept=".dwg,.dxf"
          style={{ display: "none" }}
          onChange={handleFileChange}
        />
        <CloudUploadIcon
          sx={{ fontSize: 60, color: "text.secondary", mb: 2 }}
        />
        <Typography variant="h5" gutterBottom>
          Upload DWG or DXF File
        </Typography>
        <Typography variant="body1" color="text.secondary" gutterBottom>
          Click to browse or drag and drop your file here
        </Typography>
        <Typography variant="caption" color="text.disabled">
          Supported formats: .dwg, .dxf (Max 50MB)
        </Typography>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}

      {renderLogs()}
    </Box>
  );
};

const SummaryCard = ({
  title,
  value,
  unit,
}: {
  title: string;
  value: number;
  unit: string;
}) => (
  <Card
    sx={{
      height: "100%",
      background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      color: "white",
    }}
  >
    <CardContent>
      <Typography variant="h6" gutterBottom sx={{ opacity: 0.9 }}>
        {title}
      </Typography>
      <Typography variant="h3" component="div" fontWeight="bold">
        {value}
      </Typography>
      <Typography variant="subtitle1" sx={{ opacity: 0.8 }}>
        {unit}
      </Typography>
    </CardContent>
  </Card>
);

export default QtoDemo;
