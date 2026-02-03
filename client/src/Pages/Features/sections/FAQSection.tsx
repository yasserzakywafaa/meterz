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
      question: "What file formats are supported?",
      answer:
        "Metriz supports AutoCAD DWG and DXF files from all modern versions (2007-2024). You can upload individual files or ZIP archives containing multiple drawings for bulk processing.",
    },
    {
      question: "How accurate is the AI extraction?",
      answer:
        "Our AI achieves 95%+ accuracy for standard structural drawings. The system identifies concrete elements, reinforcement, and quantities based on industry-standard annotation patterns. We recommend reviewing extracted data for complex or non-standard drawings.",
    },
    {
      question: "Can I process multiple drawings at once?",
      answer:
        "Yes! Our bulk upload feature lets you process hundreds of drawings simultaneously. Upload a ZIP archive or select multiple files, and Metriz will aggregate quantities across all drawings into a single comprehensive BOQ.",
    },
    {
      question: "Do I need a credit card to try Metriz?",
      answer:
        "No credit card required. Start with our Free plan which includes 4 projects. You can upgrade anytime when you need more capacity or advanced features.",
    },
    {
      question: "How long does processing take?",
      answer:
        "Most individual drawings are processed in under 2 minutes. Bulk uploads with multiple files typically complete in 10-15 minutes depending on file complexity and quantity. You'll see real-time progress updates during processing.",
    },
    {
      question: "What export formats are available?",
      answer:
        "Metriz exports your Bill of Quantities in professional formats including Excel (XLSX) and PDF. The exported BOQ includes itemized quantities, descriptions, and is ready for tender submission or cost estimation.",
    },
  ];

  return (
    <SectionWrapper id="faq" background="alternate">
      <SectionTitle
        title="Frequently Asked Questions"
        subtitle="Everything you need to know about Metriz"
      />

      <Grid container justifyContent="center">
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
