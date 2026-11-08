import {
  Box,
  Button,
  CircularProgress,
  Divider,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { LayerMapping } from "src/shared/types/bulkUpload";
import { useBulkUploadContext } from "../store/Provider";
import LayerMappingTable from "./LayerMappingTable";

const LayerMappingStep = () => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;
  const { prescanResult, layerMapping, enableTextMining, isProcessing } = state;

  const [localMapping, setLocalMapping] = useState<LayerMapping>(layerMapping);
  const [localTextMining, setLocalTextMining] = useState(enableTextMining);

  if (!prescanResult) return null;

  const unknownCount = Object.values(localMapping).filter(
    (e) => e.material === "unknown",
  ).length;

  const canRun = unknownCount === 0;

  const handleRunQto = async () => {
    store.setLayerMapping(localMapping);
    store.setEnableTextMining(localTextMining);
    await manager.startBulkProcessingWithMapping(localMapping, localTextMining);
  };

  return (
    <Box>
      <Box
        sx={{
          mb: 3,
          p: 3,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
        }}
      >
        <Typography sx={{ fontWeight: 600, letterSpacing: "-0.01em" }} variant="h5" gutterBottom>
          Map Layers
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 600 }}>
          Review how each CAD layer was detected and assign the correct material.
          Confirm thickness and rebar diameter where needed — these directly affect
          the quantity output.
        </Typography>

        <Box sx={{ mt: 1, display: "flex", gap: 3 }}>
          <Typography variant="caption" color="text.secondary">
            Files scanned: <strong>{prescanResult.filesScanned}</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Layers found: <strong>{prescanResult.layers.length}</strong>
          </Typography>
          {unknownCount > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="warning.main">
              {unknownCount} unassigned
            </Typography>
          )}
        </Box>
      </Box>

      <LayerMappingTable
        layers={prescanResult.layers}
        mapping={localMapping}
        onMappingChange={setLocalMapping}
        enableTextMining={localTextMining}
        onTextMiningChange={setLocalTextMining}
      />

      <Divider sx={{ my: 3 }} />

      <Box sx={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
        <Button
          variant="outlined"
          onClick={() => store.setCurrentStep("stage")}
          disabled={isProcessing}
        >
          Back
        </Button>
        <Button
          variant="contained"
          onClick={handleRunQto}
          disabled={!canRun || isProcessing}
          startIcon={isProcessing ? <CircularProgress size={16} color="inherit" /> : undefined}
        >
          {isProcessing ? "Processing…" : "Run QTO"}
        </Button>
      </Box>
    </Box>
  );
};

export default LayerMappingStep;
