import { Accordion, AccordionDetails, AccordionSummary, Box, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import { useState } from "react";

export interface FAQItem {
  question: string;
  answer: string;
}

interface FAQAccordionProps {
  items: FAQItem[];
  defaultExpanded?: number;
}

const FAQAccordion = ({ items, defaultExpanded }: FAQAccordionProps) => {
  const [expanded, setExpanded] = useState<number | false>(defaultExpanded ?? false);

  return (
    <Box sx={{ borderTop: 1, borderColor: "divider" }}>
      {items.map((item, index) => (
        <Accordion
          key={item.question}
          expanded={expanded === index}
          onChange={(_, isExpanded) => setExpanded(isExpanded ? index : false)}
          disableGutters
          square
          sx={{ borderBottom: 1, borderColor: "divider", "&::before": { display: "none" } }}
        >
          <AccordionSummary
            expandIcon={<AddIcon sx={{ fontSize: 20 }} />}
            sx={{
              px: 0,
              "& .MuiAccordionSummary-content": { my: 2 },
              "& .MuiAccordionSummary-expandIconWrapper.Mui-expanded": { transform: "rotate(45deg)" },
            }}
          >
            <Typography component="span" sx={{ fontWeight: 600 }}>
              {item.question}
            </Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ px: 0, pt: 0, pb: 2.5 }}>
            <Typography sx={{ color: "text.secondary", maxWidth: "68ch" }}>{item.answer}</Typography>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
};

export default FAQAccordion;
