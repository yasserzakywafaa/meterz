import {
  Box,
  Button,
  Card,
  CardContent,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import RefreshIcon from "@mui/icons-material/Refresh";
import { AggregatedBoqResult } from "src/shared/types/bulkUpload";

interface AggregatedResultsProps {
  result: AggregatedBoqResult;
  onReset: () => void;
}

interface SummaryCardProps {
  title: string;
  value: number;
  unit: string;
}

const SummaryCard = ({ title, value, unit }: SummaryCardProps) => (
  <Card
    sx={{
      height: "100%",
      background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      color: "white",
    }}
  >
    <CardContent>
      <Typography variant="body2" sx={{ opacity: 0.9, mb: 1 }}>
        {title}
      </Typography>
      <Typography variant="h4" component="div" fontWeight="bold">
        {value.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </Typography>
      <Typography variant="subtitle2" sx={{ opacity: 0.8 }}>
        {unit}
      </Typography>
    </CardContent>
  </Card>
);

const AggregatedResults = ({ result, onReset }: AggregatedResultsProps) => {
  const handleDownload = () => {
    const dataStr = JSON.stringify(result, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qto-bulk-results-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const successfulFiles = result.fileResults.filter((f) => f.qtoResult.success);
  const failedFiles = result.fileResults.filter((f) => !f.qtoResult.success);

  return (
    <Box sx={{ animation: "fadeIn 0.5s", mt: 3 }}>
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 3,
        }}
      >
        <Box>
          <Typography variant="h5" component="h2" color="primary" gutterBottom>
            Aggregated Quantity Takeoff Results
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {result.metadata.filesProcessed} files processed
            {result.metadata.tenderReferenceId &&
              ` | Tender: ${result.metadata.tenderReferenceId}`}
            {failedFiles.length > 0 &&
              ` | ${failedFiles.length} failed`}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            onClick={handleDownload}
          >
            Download JSON
          </Button>
          <Button
            variant="contained"
            color="secondary"
            startIcon={<RefreshIcon />}
            onClick={onReset}
          >
            New Upload
          </Button>
        </Box>
      </Box>

      {/* Summary Cards */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 2,
          mb: 4,
        }}
      >
        <SummaryCard
          title="Total Concrete Volume"
          value={result.totalConcrete.volume_m3}
          unit="m³"
        />
        <SummaryCard
          title="Total Concrete Weight"
          value={result.totalConcrete.weight_tonnes}
          unit="tonnes"
        />
        <SummaryCard
          title="Total Steel Weight"
          value={result.totalSteel.weight_tonnes}
          unit="tonnes"
        />
        <SummaryCard
          title="Total Steel Length"
          value={result.totalSteel.length_m}
          unit="m"
        />
      </Box>

      {/* Per-File Breakdown */}
      <Typography variant="h6" gutterBottom>
        Per-File Breakdown
      </Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead sx={{ bgcolor: "grey.100" }}>
            <TableRow>
              <TableCell>
                <strong>File Name</strong>
              </TableCell>
              <TableCell align="right">
                <strong>Concrete (m³)</strong>
              </TableCell>
              <TableCell align="right">
                <strong>Concrete (t)</strong>
              </TableCell>
              <TableCell align="right">
                <strong>Steel (t)</strong>
              </TableCell>
              <TableCell align="right">
                <strong>Steel (m)</strong>
              </TableCell>
              <TableCell align="center">
                <strong>Status</strong>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {result.fileResults.map((fileResult, index) => (
              <TableRow
                key={index}
                hover
                sx={{
                  bgcolor: fileResult.qtoResult.success
                    ? undefined
                    : "error.light",
                }}
              >
                <TableCell>{fileResult.fileName}</TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.concrete.volume_m3.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.concrete.weight_tonnes.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.steel.weight_tonnes.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.steel.length_m.toFixed(2)
                    : "-"}
                </TableCell>
                <TableCell align="center">
                  <Typography
                    variant="caption"
                    sx={{
                      color: fileResult.qtoResult.success
                        ? "success.main"
                        : "error.main",
                      fontWeight: 600,
                    }}
                  >
                    {fileResult.qtoResult.success ? "Success" : "Failed"}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
            {/* Totals Row */}
            <TableRow sx={{ bgcolor: "grey.200" }}>
              <TableCell>
                <strong>TOTAL</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalConcrete.volume_m3.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalConcrete.weight_tonnes.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalSteel.weight_tonnes.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalSteel.length_m.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="center">
                <strong>
                  {successfulFiles.length}/{result.fileResults.length}
                </strong>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default AggregatedResults;
