import { Box, Typography } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FAQAccordion,
} from "src/components/shared/LandingSections";
import type { FAQItem } from "src/components/shared/LandingSections";
import { InfoCallout } from "../components";

const proTips = [
  "Complete your project settings before uploading drawings. The AI uses location, currency, project type, and SMM standard to generate better descriptions and pricing.",
  "Use consistent CAD layer naming conventions (e.g., CONC-SLAB-150, REBAR-T16). The extraction engine relies on layer names to classify materials and calculate quantities.",
  "Add price source URLs that are publicly accessible and contain tabular price data. Government rate schedules and major supplier catalogs work best.",
  "Run the Financial Advisor after pricing to identify your top cost drivers. Focus your review on the top 5 items — that's where the biggest impact on your budget is.",
  "Use the Tender Pack export format for formal submissions. For internal estimates, the standard Excel export is faster to work with.",
  "Invite your team using the workspace join code. Everyone sees the same projects, so there is no need for file sharing or version confusion.",
];

const commonMistakes = [
  "Skipping Resource setup — The pricing engine cannot fill rates without resources to map to.",
  "Uploading drawings with custom unit scales without checking extracted quantities afterward.",
  "Not reviewing AI suggestions before applying — Always verify descriptions and rates match your requirements.",
  "Running Fill Rates without price source URLs configured in Settings or Resources.",
  'Forgetting to click "Save to Project" after QTO processing — Your BOQ tab will remain empty until you explicitly save.',
];

const faqItems: FAQItem[] = [
  {
    question: "How do I change the SMM standard after creating a project?",
    answer:
      "Go to your project's Settings tab, change the SMM Standard dropdown, and save. Then re-run Generate Descriptions from the BOQ tab to get descriptions in the new standard.",
  },
  {
    question: "Can I edit quantities after extraction?",
    answer:
      "Yes. The BOQ table is fully editable. Click any cell to modify quantities, descriptions, or rates. Changes are saved when you update the project.",
  },
  {
    question: "What happens if a drawing fails to process?",
    answer:
      "Failed files are marked in the processing results. Successful files are still aggregated into the BOQ. You can re-upload failed files individually after fixing them in AutoCAD.",
  },
  {
    question: "How accurate is the AI description generation?",
    answer:
      "The AI generates SMM-compliant descriptions based on your project context. Accuracy depends on the quality of your project settings (location, discipline, SMM standard). Always review suggestions before applying.",
  },
  {
    question: "Can I use Meterz for civil engineering projects?",
    answer:
      "Yes. Set your SMM standard to CESMM4 for civil engineering projects. The AI will generate descriptions following civil engineering measurement conventions.",
  },
  {
    question: "How do I share a project with my team?",
    answer:
      "Projects are workspace-level. Everyone in your workspace can see all projects. To add team members, go to the Workspace page from the sidebar and share the join code.",
  },
  {
    question: "What if I do not have price source URLs?",
    answer:
      "You can still use Meterz. Skip the automated pricing and fill rates manually in the BOQ table. Or add URLs later and re-run Fill Rates at any time.",
  },
  {
    question: "Is my data secure?",
    answer:
      "Yes. All data is encrypted in transit and at rest. Your drawings and BOQ data are isolated to your workspace and accessible only by workspace members.",
  },
];

const TipsFAQSection = () => {
  return (
    <SectionWrapper id="tips-faq" spacing="compact">
      <SectionTitle
        title="Tips, Tricks & FAQ"
        subtitle="Get the most out of Meterz with these expert recommendations"
        titleVariant="h3"
      />

      {/* Pro Tips */}
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        Pro Tips
      </Typography>

      <Box sx={{ mb: 4 }}>
        {proTips.map((tip, i) => (
          <InfoCallout key={i} variant="pro-tip">
            {tip}
          </InfoCallout>
        ))}
      </Box>

      {/* Common Mistakes */}
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        Common Mistakes to Avoid
      </Typography>

      <Box sx={{ mb: 5 }}>
        {commonMistakes.map((mistake, i) => (
          <InfoCallout key={i} variant="warning">
            {mistake}
          </InfoCallout>
        ))}
      </Box>

      {/* FAQ */}
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        Frequently Asked Questions
      </Typography>

      <FAQAccordion items={faqItems} />
    </SectionWrapper>
  );
};

export default TipsFAQSection;
