import { AddCircleOutlineOutlined, Inventory2, Settings } from "@mui/icons-material";
import { Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  StepCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";

const ProjectSetupSection = () => {
  return (
    <SectionWrapper id="project-setup" background="alternate" spacing="compact">
      <SectionTitle
        title="Setting Up Your Project"
        subtitle="Create your project and configure the context that drives AI and pricing"
        titleVariant="h3"
      />

      <Grid container spacing={4} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StepCard
            stepNumber={1}
            icon={<AddCircleOutlineOutlined />}
            title="Create Project"
            description="Give your project a name, set start and end dates, and add an optional description. This is your project's identity throughout the workflow."
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StepCard
            stepNumber={2}
            icon={<Settings />}
            title="Configure Settings"
            description="Set your project's location (country/region), currency, project type, budget target, risk profile, and SMM standard (NRM2 or CESMM4)."
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StepCard
            stepNumber={3}
            icon={<Inventory2 />}
            title="Set Up Resources"
            description="Define your resource library: materials (concrete, steel, bricks), labor rates, and plant costs. Each resource has a name, type, unit, and optional price URL."
          />
        </Grid>
      </Grid>

      <ConceptExplainer title="What is an SMM Standard?">
        SMM (Standard Method of Measurement) defines how construction work items
        should be described and measured in a BOQ. Meterz supports <strong>NRM2</strong>{" "}
        (New Rules of Measurement 2, used in the UK) and <strong>CESMM4</strong>{" "}
        (Civil Engineering Standard Method of Measurement 4). Your choice determines
        the style and structure of AI-generated descriptions.
      </ConceptExplainer>

      <ConceptExplainer title="What are Price Source URLs?">
        These are web pages containing current material or labor prices (e.g., a
        supplier price list page, a government rate schedule). Meterz fetches these
        pages and uses AI to extract relevant prices when filling your BOQ rates
        automatically.
      </ConceptExplainer>

      <ConceptExplainer title="What is a Risk Profile?">
        Your risk profile (Low, Medium, High) determines the contingency percentage
        automatically applied to rates. Low = ~5%, Medium = ~10%, High = ~15%. This
        accounts for uncertainties in pricing and ensures your estimates include
        appropriate buffers.
      </ConceptExplainer>

      <InfoCallout variant="pro-tip">
        Set your currency and location before uploading drawings. The AI uses these
        to generate context-aware descriptions and find region-specific pricing.
      </InfoCallout>

      <InfoCallout variant="warning">
        Skipping the Resources setup is one of the most common mistakes. Without
        resources, the pricing engine has nothing to map BOQ items to. Add at least
        your key materials (concrete, steel, bricks) before running Fill Rates.
      </InfoCallout>
    </SectionWrapper>
  );
};

export default ProjectSetupSection;
