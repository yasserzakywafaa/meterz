import { Box, Link, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

/** The section that explains each step, in the order of `howItWorks.overview.steps`. */
const SECTION_IDS = ["quantities", "quantities", "quantities", "drawing", "boq"];

/** The steps of a takeoff, in order. Each leads to the section that explains it. */
const WorkflowStepper = () => {
  const { t } = useTranslation("page");
  const steps = t("howItWorks.overview.steps", { returnObjects: true }) as { title: string; text: string }[];

  return (
    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(5, minmax(0, 1fr))" }, columnGap: 3, rowGap: 3 }}>
      {steps.map((step, index) => (
        <Box component="li" key={step.title} sx={{ borderTop: 2, borderColor: "primary.main", pt: 1.5 }}>
          <Typography component="span" aria-hidden sx={{ display: "block", color: "primary.main", fontSize: "1.75rem", lineHeight: 1.2, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {index + 1}
          </Typography>
          <Link
            component="button"
            onClick={() => document.getElementById(SECTION_IDS[index])?.scrollIntoView({ behavior: "smooth", block: "start" })}
            sx={{ display: "block", mt: 0.5, fontSize: "1.0625rem", fontWeight: 600, textAlign: "start", color: "text.primary" }}
          >
            {step.title}
          </Link>
          <Typography variant="body2" sx={{ mt: 0.75, color: "text.secondary" }}>
            {step.text}
          </Typography>
        </Box>
      ))}
    </Box>
  );
};

export default WorkflowStepper;
