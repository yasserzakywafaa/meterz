import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import React, { ChangeEvent, useState } from "react";

import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import DownloadIcon from "@mui/icons-material/Download";
import END_POINTS from "src/application/shared/endpoints";
import RefreshIcon from "@mui/icons-material/Refresh";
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

const QtoDemo = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<QtoResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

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

    const formData = new FormData();
    formData.append("dwgFile", fileToUpload);

    try {
      // Using axios as it is in package.json
      const response = await axios.post(
        END_POINTS.DASHBOARD.QTO_DEMO.UPLOAD,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        },
      );

      const result = response.data;

      if (result.success) {
        setResults(result);
      } else {
        setError(result.error || "Failed to process file");
      }
    } catch (err: any) {
      console.error(err);
      setError(
        err.response?.data?.error ||
          "Connection error. Make sure the API server is running.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setResults(null);
    setError(null);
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
            <TableHead sx={{ bgcolor: "grey.100" }}>
              <TableRow>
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
