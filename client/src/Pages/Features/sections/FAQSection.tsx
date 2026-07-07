import { Box, Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FAQAccordion,
  FAQItem,
} from "src/components/shared/LandingSections";

const FAQSection = () => {
  const faqs: FAQItem[] = [
    {
      question: "What file formats does Meterz support?",
      answer:
        "Meterz supports AutoCAD DWG and DXF files. You can upload individual files or ZIP archives containing multiple drawings. The system processes them and extracts quantities for concrete, steel, and other materials.",
    },
    {
      question: "What does the AI actually do?",
      answer:
        "Meterz uses AI for two key tasks: generating SMM-compliant descriptions for your BOQ line items, and filling unit rates based on your configured price sources and resource library. You review and accept each suggestion before it's applied.",
    },
    {
      question: "How does the team workspace work?",
      answer:
        "When you sign up, you create a workspace for your company or team. You get a join code you can share with colleagues — they enter the code to join your workspace. Everyone in the workspace sees the same projects and can collaborate on BOQs.",
    },
    {
      question: "Can I process multiple drawings at once?",
      answer:
        "Yes. Upload a ZIP archive or select multiple DWG/DXF files, and Meterz will process them all and aggregate quantities across every drawing into a single BOQ. You can track progress with real-time processing logs.",
    },
    {
      question: "What export formats are available?",
      answer:
        "Meterz offers three export options: a standard Excel spreadsheet, a detailed Tender Pack with extended information, and a professional PDF. All formats include itemized quantities, descriptions, rates, and amounts — ready for tender submission.",
    },
    {
      question: "What currencies and measurement standards are supported?",
      answer:
        "You can set your project currency to EGP, USD, EUR, or GBP. For AI descriptions, you can choose between SMM standards like NRM2 or CESMM4. The system uses your project's country, region, and discipline to generate context-aware outputs.",
    },
  ];

  return (
    <SectionWrapper id="faq" background="alternate">
      <SectionTitle
        title="Frequently Asked Questions"
        subtitle="Everything you need to know about Meterz"
      />
      <Grid container sx={{
        justifyContent: "center"
      }}>
        <Grid size={{ xs: 12, md: 10, lg: 8 }}>
          <Box>
            <FAQAccordion items={faqs} defaultExpanded={0} />
          </Box>
        </Grid>
      </Grid>
    </SectionWrapper>
  );
};

export default FAQSection;
