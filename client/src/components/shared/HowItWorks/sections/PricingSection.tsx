import { Add as AddIcon, DragHandle } from "@mui/icons-material";
import { Box, Chip, Typography } from "@mui/material";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";

const pricingSteps = [
  "Go to the BOQ tab in your project",
  'Click "Fill Rates from Prices"',
  "Meterz fetches content from your configured price source URLs",
  "AI extracts relevant prices from the fetched pages",
  "BOQ items are mapped to your resources by description and unit",
  "Rates are calculated with contingency applied based on your risk profile",
  "The table refreshes with filled rates and amounts",
];

const PricingSection = () => {
  return (
    <SectionWrapper id="pricing" spacing="compact">
      <SectionTitle
        title="Pricing: Automated Rate Buildup"
        subtitle="Fill rates using live prices, your resource library, and intelligent rate formulas"
        titleVariant="h3"
      />
      {/* Rate Formula Visualization */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          py: 3,
          px: 2,
          mb: 4,
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          bgcolor: "background.paper",
        }}
      >
        <Chip label="Material Rate" variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label="Labor Rate" variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label="Plant Rate" variant="outlined" sx={{ fontWeight: 600 }} />
        <AddIcon sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip label="Contingency %" variant="outlined" sx={{ fontWeight: 600 }} />
        <DragHandle sx={{ color: "text.secondary", fontSize: 20 }} />
        <Chip
          label="Unit Rate"
          sx={{
            fontWeight: 700,
            bgcolor: primaryColor,
            color: "white",
            borderColor: primaryColor,
          }}
        />
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        How Pricing Works
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {pricingSteps.map((step, i) => (
          <Box component="li" key={i} sx={{ mb: 1.5, pl: 1 }}>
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
      <ConceptExplainer title="What is a Rate Buildup?">
        A rate buildup (or rate build-up) is the construction industry method of
        calculating a unit rate for a BOQ item by summing the costs of all inputs:
        materials, labor, and plant/equipment. In Meterz, the pricing engine does this
        automatically by mapping BOQ items to your resource library and applying
        contingency from your risk profile.
      </ConceptExplainer>
      <ConceptExplainer title="How does live pricing work?">
        You provide URLs to web pages containing current prices (e.g., a supplier
        catalog, a government schedule of rates). When you click Fill Rates, Meterz
        fetches those pages, uses AI to extract price data, and maps it to your BOQ
        items. This ensures your rates reflect current market conditions rather than
        outdated historical data.
      </ConceptExplainer>
      <InfoCallout variant="warning">
        Running Fill Rates without price source URLs configured is a common mistake.
        The pricing engine needs URLs to fetch prices from. Add them in your project
        Settings tab or in your Resources before running pricing.
      </InfoCallout>
    </SectionWrapper>
  );
};

export default PricingSection;
