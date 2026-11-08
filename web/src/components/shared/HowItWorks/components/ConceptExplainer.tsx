import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { primaryColor } from "src/application/shared/themes";
import { ReactNode } from "react";

interface ConceptExplainerProps {
  title: string;
  children: ReactNode;
  defaultExpanded?: boolean;
}

const ConceptExplainer = ({
  title,
  children,
  defaultExpanded = false,
}: ConceptExplainerProps) => {
  return (
    <Accordion
      defaultExpanded={defaultExpanded}
      disableGutters
      elevation={0}
      sx={{
        border: "1px solid",
        borderColor: "divider",
        my: 1.5,
        "&:before": { display: "none" },
        "&.Mui-expanded": { borderColor: primaryColor },
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon />}
        sx={{
          px: 2.5,
          py: 0.5,
          "& .MuiAccordionSummary-content": { my: 1.5 },
        }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ px: 2.5, pb: 2.5, pt: 0 }}>
        <Typography
          variant="body2"
          component="div"
          sx={{
            color: "text.secondary",
            lineHeight: 1.7
          }}>
          {children}
        </Typography>
      </AccordionDetails>
    </Accordion>
  );
};

export default ConceptExplainer;
