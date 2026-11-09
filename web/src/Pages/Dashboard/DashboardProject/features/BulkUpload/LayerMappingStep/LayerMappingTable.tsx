import {
  Alert,
  Box,
  Chip,
  FormControl,
  FormControlLabel,
  MenuItem,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ElementType,
  LayerInfo,
  LayerMapping,
  LayerMappingEntry,
  LayerMaterial,
} from "src/shared/types/bulkUpload";

interface LayerMappingTableProps {
  layers: LayerInfo[];
  mapping: LayerMapping;
  onMappingChange: (mapping: LayerMapping) => void;
  enableTextMining: boolean;
  onTextMiningChange: (enabled: boolean) => void;
}

const MATERIAL_OPTIONS: {
  value: LayerMaterial;
  label: string;
  color: string;
}[] = [
  { value: "concrete", label: "Concrete", color: "#8d6e63" },
  { value: "steel", label: "Steel", color: "#1565c0" },
  { value: "deduction", label: "Deduction (void)", color: "#c62828" },
  { value: "annotation", label: "Annotation / ignore", color: "#9e9e9e" },
  { value: "unknown", label: "— unassigned —", color: "#f57c00" },
];

const ELEMENT_TYPE_OPTIONS: { value: ElementType; label: string }[] = [
  { value: "slab", label: "Slab" },
  { value: "wall", label: "Wall" },
  { value: "beam", label: "Beam" },
  { value: "column", label: "Column" },
  { value: "foundation", label: "Foundation" },
  { value: "footing", label: "Footing" },
  { value: "raft", label: "Raft" },
  { value: "pile", label: "Pile" },
];

const autoDetectedColor = (mat: LayerMaterial): string =>
  MATERIAL_OPTIONS.find((o) => o.value === mat)?.color ?? "#9e9e9e";

const LayerMappingTable = ({
  layers,
  mapping,
  onMappingChange,
  enableTextMining,
  onTextMiningChange,
}: LayerMappingTableProps) => {
  const updateEntry = (
    layerName: string,
    patch: Partial<LayerMappingEntry>,
  ) => {
    onMappingChange({
      ...mapping,
      [layerName]: { ...mapping[layerName], ...patch },
    });
  };

  const unknownCount = Object.values(mapping).filter(
    (e) => e.material === "unknown",
  ).length;
  const missingThickness = layers.filter((l) => {
    const e = mapping[l.name];
    return e?.material === "concrete" && !e.thicknessMm && !l.thicknessHint;
  }).length;
  const missingDiameter = layers.filter((l) => {
    const e = mapping[l.name];
    return e?.material === "steel" && !e.diameterMm && !l.diameterHint;
  }).length;

  return (
    <Box>
      {unknownCount > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {unknownCount} layer{unknownCount > 1 ? "s" : ""} still unassigned —
          assign a material before running QTO.
        </Alert>
      )}
      {(missingThickness > 0 || missingDiameter > 0) && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {missingThickness > 0 &&
            `${missingThickness} concrete layer(s) need thickness. `}
          {missingDiameter > 0 &&
            `${missingDiameter} steel layer(s) need rebar diameter. `}
          Defaults will apply where left blank.
        </Alert>
      )}

      <FormControlLabel
        sx={{ mb: 2 }}
        control={
          <Switch
            checked={enableTextMining}
            onChange={(e) => onTextMiningChange(e.target.checked)}
            size="small"
          />
        }
        label={
          <Typography variant="body2">
            Read rebar callouts (text mining){" "}
            <Tooltip title="Reads rebar callouts such as 'T12-150 L=4000' with its spread dimension, '3T16 T&B' next to a drawn bar, and slab meshes like 'T12@150 B'. Bars it can measure from the drawing are added to totals; callouts that would need an assumed span or length are listed for review instead.">
              <Chip
                label="measured only"
                size="small"
                sx={{ ml: 0.5, fontSize: 10 }}
              />
            </Tooltip>
          </Typography>
        }
      />

      <TableContainer
        sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1 }}
      >
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontWeight: 600, minWidth: 160 }}>
                Layer Name
              </TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Entities</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Auto-detected</TableCell>
              <TableCell sx={{ fontWeight: 600, minWidth: 180 }}>
                Assign as
              </TableCell>
              <TableCell sx={{ fontWeight: 600, minWidth: 110 }}>
                Thickness (mm)
              </TableCell>
              <TableCell sx={{ fontWeight: 600, minWidth: 110 }}>
                Diameter (mm)
              </TableCell>
              <TableCell sx={{ fontWeight: 600, minWidth: 130 }}>
                Element type
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {layers.map((layer) => {
              const entry = mapping[layer.name] ?? {
                material: "unknown" as LayerMaterial,
              };
              const isConcrete = entry.material === "concrete";
              const isSteel = entry.material === "steel";
              const isUnknown = entry.material === "unknown";

              return (
                <TableRow
                  key={layer.name}
                  sx={{ bgcolor: isUnknown ? "warning.50" : undefined }}
                >
                  {/* Layer name */}
                  <TableCell>
                    <Typography sx={{ fontFamily: "monospace", fontWeight: 500 }}
                      variant="body2"
                    >
                      {layer.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {Object.entries(layer.entityTypes)
                        .map(([t, c]) => `${t}:${c}`)
                        .join(", ")}
                    </Typography>
                  </TableCell>

                  {/* Entity count */}
                  <TableCell>
                    <Typography variant="body2">{layer.entityCount}</Typography>
                  </TableCell>

                  {/* Auto-detected chip */}
                  <TableCell>
                    <Chip
                      label={layer.autoDetected}
                      size="small"
                      sx={{
                        bgcolor: autoDetectedColor(layer.autoDetected),
                        color: "#fff",
                        fontSize: 11,
                      }}
                    />
                  </TableCell>

                  {/* Assign material */}
                  <TableCell>
                    <FormControl fullWidth size="small">
                      <Select
                        value={entry.material}
                        onChange={(e) =>
                          updateEntry(layer.name, {
                            material: e.target.value as LayerMaterial,
                          })
                        }
                        sx={{ fontSize: 13 }}
                      >
                        {MATERIAL_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt.value}
                            value={opt.value}
                            sx={{ fontSize: 13 }}
                          >
                            <Box
                              component="span"
                              sx={{
                                display: "inline-block",
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                bgcolor: opt.color,
                                mr: 1,
                              }}
                            />
                            {opt.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </TableCell>

                  {/* Thickness */}
                  <TableCell>
                    {isConcrete || entry.material === "deduction" ? (
                      <TextField
                        size="small"
                        type="number"
                        placeholder={
                          layer.thicknessHint
                            ? `${layer.thicknessHint}`
                            : "e.g. 200"
                        }
                        value={entry.thicknessMm ?? ""}
                        onChange={(e) =>
                          updateEntry(layer.name, {
                            thicknessMm: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                        slotProps={{ htmlInput: { min: 50, max: 2000 } }}
                        sx={{ width: 90 }}
                      />
                    ) : (
                      <Typography variant="body2" color="text.disabled">
                        —
                      </Typography>
                    )}
                  </TableCell>

                  {/* Diameter */}
                  <TableCell>
                    {isSteel ? (
                      <TextField
                        size="small"
                        type="number"
                        placeholder={
                          layer.diameterHint
                            ? `${layer.diameterHint}`
                            : "e.g. 16"
                        }
                        value={entry.diameterMm ?? ""}
                        onChange={(e) =>
                          updateEntry(layer.name, {
                            diameterMm: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                        slotProps={{ htmlInput: { min: 5, max: 60 } }}
                        sx={{ width: 80 }}
                      />
                    ) : (
                      <Typography variant="body2" color="text.disabled">
                        —
                      </Typography>
                    )}
                  </TableCell>

                  {/* Element type */}
                  <TableCell>
                    {isConcrete || isSteel ? (
                      <FormControl fullWidth size="small">
                        <Select
                          displayEmpty
                          value={entry.elementType ?? ""}
                          onChange={(e) =>
                            updateEntry(layer.name, {
                              elementType: (e.target.value || undefined) as
                                | ElementType
                                | undefined,
                            })
                          }
                          sx={{ fontSize: 13 }}
                        >
                          <MenuItem value="" sx={{ fontSize: 13 }}>
                            <em>Auto</em>
                          </MenuItem>
                          {ELEMENT_TYPE_OPTIONS.map((opt) => (
                            <MenuItem
                              key={opt.value}
                              value={opt.value}
                              sx={{ fontSize: 13 }}
                            >
                              {opt.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    ) : (
                      <Typography variant="body2" color="text.disabled">
                        —
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default LayerMappingTable;
