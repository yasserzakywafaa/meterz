import { ArrowForward } from "@mui/icons-material";
import { Box, Typography, useMediaQuery, useTheme } from "@mui/material";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";

const usageSteps = [
  "Go to the BOQ tab after Quantity Takeoff data has been saved",
  'Click "Generate Descriptions"',
  "AI processes each line item using your project's SMM standard and context (location, discipline, project type)",
  "Review the suggestion table showing Current Description vs. Suggested Description",
  "Accept, edit, or decline each suggestion individually — or use Apply All",
  "Descriptions are updated and saved to your project BOQ",
];

const SmartMapperSection = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  return (
    <SectionWrapper id="smart-mapper" background="alternate" spacing="compact">
      <SectionTitle
        title="Smart Mapper: AI-Generated Descriptions"
        subtitle="Turn raw extraction data into professional, SMM-compliant BOQ descriptions"
        titleVariant="h3"
      />
      {/* Before/After Comparison */}
      <Box
        sx={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          gap: 2,
          alignItems: "stretch",
          mb: 4,
        }}
      >
        <Box
          sx={{
            flex: 1,
            p: 2.5,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
            bgcolor: "background.paper",
          }}
        >
          <Typography
            variant="overline"
            sx={{ color: "text.secondary", fontWeight: 700, letterSpacing: 1 }}
          >
            Before — Raw QTO
          </Typography>
          <Typography variant="body2" sx={{ mt: 1, fontFamily: "monospace" }}>
            Concrete Works (Walls, Slabs, Foundations) — m³ — 245.50
          </Typography>
        </Box>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: primaryColor,
          }}
        >
          <ArrowForward
            sx={{
              fontSize: 28,
              transform: isMobile ? "rotate(90deg)" : "none",
            }}
          />
        </Box>

        <Box
          sx={{
            flex: 1,
            p: 2.5,
            border: "2px solid",
            borderColor: primaryColor,
            borderRadius: 1,
            bgcolor: "background.paper",
          }}
        >
          <Typography
            variant="overline"
            sx={{ color: primaryColor, fontWeight: 700, letterSpacing: 1 }}
          >
            After — Smart Mapper
          </Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Reinforced in-situ concrete; grade C30/37; in walls; thickness
            200–350mm; including formwork, both sides — m³ — 245.50
          </Typography>
        </Box>
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        How to Use It
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {usageSteps.map((step, i) => (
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
      <ConceptExplainer title="NRM2 vs CESMM4 — Which should I choose?">
        <strong>NRM2</strong> (New Rules of Measurement 2) is the UK standard for
        detailed measurement of building works. Use it for building projects
        (residential, commercial, high-rise).{" "}
        <strong>CESMM4</strong> (Civil Engineering Standard Method of Measurement 4)
        is for civil engineering works (roads, bridges, tunnels). Choose based on your
        project type. If unsure, NRM2 is the most common choice.
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">
        The AI uses your project's country, region, discipline, and SMM standard to
        generate descriptions. The more complete your project settings, the better the
        descriptions will be.
      </InfoCallout>
      <InfoCallout variant="note">
        You always have the final say. Every AI suggestion must be reviewed and accepted
        before it is applied to your BOQ. You can edit suggestions inline before
        accepting them.
      </InfoCallout>
    </SectionWrapper>
  );
};

export default SmartMapperSection;
