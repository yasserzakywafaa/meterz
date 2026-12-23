import { Accordion, AccordionDetails, AccordionSummary, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import { ReactNode } from "react";

const ConceptExplainer = ({ title, children }: { title: string; children: ReactNode }) => (
  <Accordion
    disableGutters
    square
    sx={{ maxWidth: 860, borderBottom: 1, borderColor: "divider", "&::before": { display: "none" } }}
  >
    <AccordionSummary
      expandIcon={<AddIcon sx={{ fontSize: 20 }} />}
      sx={{ px: 0, "& .MuiAccordionSummary-expandIconWrapper.Mui-expanded": { transform: "rotate(45deg)" } }}
    >
      <Typography component="span" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
    </AccordionSummary>
    <AccordionDetails sx={{ px: 0, pt: 0, pb: 2.5 }}>
      <Typography component="div" sx={{ color: "text.secondary", maxWidth: "68ch" }}>
        {children}
      </Typography>
    </AccordionDetails>
  </Accordion>
);

export default ConceptExplainer;
