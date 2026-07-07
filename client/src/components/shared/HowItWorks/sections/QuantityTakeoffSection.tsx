import { FolderZip, InsertDriveFile } from "@mui/icons-material";
import {
  Box,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FeatureCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";

const uploadSteps = [
  "Open your project and go to the Quantity Takeoff tab",
  "(Optional) Fill the tender form: reference ID, submission deadline, discipline",
  "Drag-and-drop files or click to select (up to 30 files at once)",
  "Review staged files — remove any unwanted files before processing",
  "Click Start Processing and watch live progress logs",
  "Review aggregated results: BOQ table + concrete/steel summary cards",
  'Click Save to Project to populate the BOQ tab',
];

const extractionData = [
  {
    material: "Concrete",
    detected: "Slabs, walls, foundations from layer names (e.g., CONC-SLAB, CONC-WALL, FOUNDATION)",
    units: "Volume (m\u00B3), Area (m\u00B2), Weight (tonnes)",
  },
  {
    material: "Steel / Rebar",
    detected: 'Rebar from layer names (REBAR, STEEL), text counts (e.g., "20-T16", "T12@200")',
    units: "Length (m), Weight (tonnes)",
  },
];

const QuantityTakeoffSection = () => {
  return (
    <SectionWrapper id="quantity-takeoff" spacing="compact">
      <SectionTitle
        title="Quantity Takeoff: From Drawings to Data"
        subtitle="Upload DWG/DXF files and let Meterz extract quantities automatically"
        titleVariant="h3"
      />
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FeatureCard
            icon={<InsertDriveFile />}
            title="DWG & DXF Files"
            description="Upload individual AutoCAD drawing files. Meterz processes each file and extracts quantities from layers, blocks, and text entities."
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FeatureCard
            icon={<FolderZip />}
            title="ZIP Archives"
            description="Upload a ZIP containing multiple DWG/DXF files. Meterz extracts and processes every drawing, then aggregates results into a single BOQ."
          />
        </Grid>
      </Grid>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        How to Upload & Process
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {uploadSteps.map((step, i) => (
          <Box
            component="li"
            key={i}
            sx={{
              mb: 1.5,
              pl: 1,
              "& strong": { color: primaryColor },
            }}
          >
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                lineHeight: 1.7
              }}>
              {step}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        What Gets Extracted
      </Typography>
      <TableContainer sx={{ mb: 3, border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: "action.hover" }}>
              <TableCell sx={{ fontWeight: 700 }}>Material</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>What's Detected</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Units</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {extractionData.map((row) => (
              <TableRow key={row.material}>
                <TableCell sx={{ fontWeight: 600 }}>{row.material}</TableCell>
                <TableCell>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {row.detected}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {row.units}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 3,
          lineHeight: 1.7
        }}>
        When you upload multiple files, Meterz merges identical line items (same
        description + unit) across all drawings, summing quantities into a single BOQ.
        Item numbers are renumbered automatically.
      </Typography>
      <ConceptExplainer title="How does layer detection work?">
        Meterz reads AutoCAD layer names to identify material types. Layers matching
        keywords like CONC-SLAB, FOUNDATION, REBAR are automatically classified.
        Thickness is read from layer names (e.g., SLAB-150 = 150mm). Annotations,
        dimensions, grid lines, and formwork layers are excluded to keep the BOQ clean.
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">
        Name your CAD layers using standard naming conventions (e.g., CONC-SLAB-150,
        REBAR-T16). The more consistent your layer names, the more accurate the
        extraction.
      </InfoCallout>
      <InfoCallout variant="warning">
        Uploading files with non-standard units can cause issues. Meterz auto-detects
        units from the DWG header (mm, cm, m, inches, feet) and normalizes to meters.
        If your drawings use custom unit scales, check the extracted quantities carefully.
      </InfoCallout>
    </SectionWrapper>
  );
};

export default QuantityTakeoffSection;
