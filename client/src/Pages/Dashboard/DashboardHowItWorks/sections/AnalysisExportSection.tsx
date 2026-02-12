import { Description, PictureAsPdf, TableChart } from "@mui/icons-material";
import { Box, Grid, Typography } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FeatureCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";

const AnalysisExportSection = () => {
  return (
    <SectionWrapper id="analysis-export" background="alternate" spacing="compact">
      <SectionTitle
        title="Analysis & Export"
        subtitle="Analyze your BOQ against budget targets and export professional tender documents"
        titleVariant="h3"
      />

      {/* Financial Advisor Sub-section */}
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        Financial Advisor
      </Typography>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.7 }}>
        Once your BOQ is priced, the Financial Advisor gives you instant budget
        intelligence:
      </Typography>

      <Box component="ul" sx={{ pl: 2.5, mb: 3 }}>
        {[
          "Financial Summary — Total cost, budget target, variance (amount and percentage), and a clear Within Budget / Over Budget indicator.",
          "Pareto Analysis — A ranked table of your top cost-driving items with cumulative percentages, showing which 20% of items make up 80% of cost.",
          'Value Engineering — Click "Get Suggestions" and AI recommends alternatives: substitute materials, scope reductions, and optimizations with estimated savings.',
        ].map((item, i) => (
          <Box component="li" key={i} sx={{ mb: 1.5 }}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
              <strong>{item.split(" — ")[0]}</strong> —{" "}
              {item.split(" — ").slice(1).join(" — ")}
            </Typography>
          </Box>
        ))}
      </Box>

      <ConceptExplainer title="What is Pareto Analysis (80/20 Rule)?">
        Pareto analysis identifies the vital few items that account for the majority
        of cost. Typically, 20% of BOQ items represent 80% of the total cost. By
        focusing value engineering efforts on these top items, you get the biggest
        impact on reducing overall project cost.
      </ConceptExplainer>

      <ConceptExplainer title="What is Value Engineering?">
        Value engineering is the systematic process of improving value by examining
        functions and reducing costs without sacrificing quality. In Metriz, AI
        suggests alternatives — such as substituting Grade C30 concrete for Grade C40
        where structurally acceptable, or adjusting rebar spacing — with estimated
        savings for each suggestion.
      </ConceptExplainer>

      {/* Export Formats Sub-section */}
      <Typography variant="h6" sx={{ fontWeight: 600, mt: 5, mb: 2 }}>
        Export Formats
      </Typography>

      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<TableChart />}
            title="Excel (Standard)"
            description="Single-sheet Excel spreadsheet with all BOQ items: item number, description, quantity, unit, rate, and amount. Ready for further editing or sharing."
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<Description />}
            title="Tender Pack"
            description="Multi-sheet XLSX with professional formatting: Cover Sheet, Summary Sheet, and detailed BOQ Sheet. Ready for formal tender submission."
            variant="highlighted"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<PictureAsPdf />}
            title="PDF"
            description="Single-document PDF with formatted BOQ table. Ideal for client review, printing, or archiving completed estimates."
          />
        </Grid>
      </Grid>

      <InfoCallout variant="pro-tip">
        Use the Tender Pack export for formal submissions. It includes a cover sheet
        with your project details and tender reference, saving you the time of
        formatting a presentation document.
      </InfoCallout>
    </SectionWrapper>
  );
};

export default AnalysisExportSection;
