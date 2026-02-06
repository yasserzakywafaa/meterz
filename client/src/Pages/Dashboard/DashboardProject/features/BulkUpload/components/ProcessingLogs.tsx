import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Divider,
  Typography,
} from "@mui/material";
import { LogEntry, LogLevel } from "src/shared/types/bulkUpload";
import { useEffect, useRef } from "react";

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InfoIcon from "@mui/icons-material/Info";
import TerminalIcon from "@mui/icons-material/Terminal";
import { primaryColor } from "src/application/shared/themes";

interface ProcessingLogsProps {
  logs: LogEntry[];
  isProcessing: boolean;
}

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

const ProcessingLogs = ({ logs, isProcessing }: ProcessingLogsProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  if (logs.length === 0) {
    return null;
  }

  return (
    <Accordion
      defaultExpanded={isProcessing}
      sx={{
        mt: 2,
        bgcolor: "#1e1e1e",
        overflow: "hidden",
        border: `1px solid ${primaryColor}`,
        boxShadow: "0 4px 20px rgba(0,0,0,0.3)",
        "&:before": { display: "none" },
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon sx={{ color: "#aaa" }} />}
        sx={{
          bgcolor: "#2d2d2d",
          borderBottom: "1px solid #333",
          "&:hover": { bgcolor: "#3d3d3d" },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <TerminalIcon sx={{ fontSize: 18, color: "#aaa" }} />
          <Typography
            variant="caption"
            sx={{ color: "#aaa", fontWeight: "bold", letterSpacing: 1 }}
          >
            PROCESSING LOGS ({logs.length})
          </Typography>
        </Box>
      </AccordionSummary>

      <AccordionDetails sx={{ p: 0 }}>
        <Box
          ref={scrollRef}
          sx={{
            p: 2,
            maxHeight: 300,
            overflowY: "auto",
            fontFamily: "'Fira Code', 'Consolas', monospace",
            fontSize: "13px",
            lineHeight: 1.6,
            "&::-webkit-scrollbar": {
              width: "8px",
            },
            "&::-webkit-scrollbar-track": {
              bgcolor: "transparent",
            },
            "&::-webkit-scrollbar-thumb": {
              bgcolor: "#444",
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
                    {log.fileIndex !== undefined && (
                      <Box
                        component="span"
                        sx={{ color: primaryColor, ml: 0.5 }}
                      >
                        [F{log.fileIndex + 1}]
                      </Box>
                    )}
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
      </AccordionDetails>
    </Accordion>
  );
};

export default ProcessingLogs;
