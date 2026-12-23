import { Box, Link } from "@mui/material";
import { useTranslation } from "react-i18next";

/** The section that explains each step, in the order of `howItWorks.overview.steps`. */
const SECTION_IDS = [
  "project-setup",
  "project-setup",
  "project-setup",
  "quantity-takeoff",
  "descriptions",
  "pricing",
  "analysis-export",
  "analysis-export",
];

const WorkflowStepper = () => {
  const { t } = useTranslation("page");
  const steps = t("howItWorks.overview.steps", { returnObjects: true }) as string[];

  return (
    <Box
      component="ol"
      sx={{
        listStyle: "none",
        m: 0,
        p: 0,
        display: "grid",
        gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
        columnGap: 3,
        rowGap: { xs: 2, md: 3 },
      }}
    >
      {steps.map((step, index) => (
        <Box component="li" key={step} sx={{ borderTop: 1, borderColor: "borderStrong", pt: 1.25 }}>
          <Link
            component="button"
            onClick={() =>
              document.getElementById(SECTION_IDS[index])?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
            sx={{ display: "flex", gap: 1.25, py: 0.5, fontSize: "1rem", fontWeight: 600, textAlign: "start", color: "text.primary" }}
          >
            <Box component="span" sx={{ color: "primary.main", fontVariantNumeric: "tabular-nums" }}>
              {index + 1}
            </Box>
            {step}
          </Link>
        </Box>
      ))}
    </Box>
  );
};

export default WorkflowStepper;
