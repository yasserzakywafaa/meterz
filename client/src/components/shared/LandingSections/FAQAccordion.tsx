import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useState } from "react";
import { primaryColor } from "src/application/shared/themes";

export interface FAQItem {
  question: string;
  answer: string;
}

interface FAQAccordionProps {
  items: FAQItem[];
  defaultExpanded?: number;
}

const FAQAccordion = ({ items, defaultExpanded }: FAQAccordionProps) => {
  const [expanded, setExpanded] = useState<number | false>(
    defaultExpanded !== undefined ? defaultExpanded : false
  );

  const handleChange =
    (panel: number) => (_: React.SyntheticEvent, isExpanded: boolean) => {
      setExpanded(isExpanded ? panel : false);
    };

  return (
    <>
      {items.map((item, index) => (
        <Accordion
          key={index}
          expanded={expanded === index}
          onChange={handleChange(index)}
          disableGutters
          elevation={0}
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "8px !important",
            mb: 2,
            "&:before": {
              display: "none",
            },
            "&.Mui-expanded": {
              borderColor: primaryColor,
            },
          }}
        >
          <AccordionSummary
            expandIcon={
              <ExpandMoreIcon
                sx={{
                  color: expanded === index ? primaryColor : "text.secondary",
                }}
              />
            }
            sx={{
              px: 3,
              py: 1,
              "& .MuiAccordionSummary-content": {
                my: 2,
              },
            }}
          >
            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 600,
                color: expanded === index ? primaryColor : "text.primary",
              }}
            >
              {item.question}
            </Typography>
          </AccordionSummary>
          <AccordionDetails
            sx={{
              px: 3,
              pb: 3,
              pt: 0,
            }}
          >
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ lineHeight: 1.7 }}
            >
              {item.answer}
            </Typography>
          </AccordionDetails>
        </Accordion>
      ))}
    </>
  );
};

export default FAQAccordion;
