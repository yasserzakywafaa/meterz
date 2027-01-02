import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";

import { FAQItem, SectionTitle, SectionWrapper, StepList } from "src/components/shared/LandingSections";
import { ConceptExplainer } from "../components";

/** The optional part after the quantities. */
const PricesSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="prices" spacing="compact">
      <SectionTitle title={t("howItWorks.prices.title")} subtitle={t("howItWorks.prices.subtitle")} titleVariant="h3" />
      <StepList steps={t("howItWorks.prices.steps", { returnObjects: true }) as string[]} />
      <Box>
        {(t("howItWorks.prices.concepts", { returnObjects: true }) as FAQItem[]).map(({ question, answer }) => (
          <ConceptExplainer key={question} title={question}>
            {answer}
          </ConceptExplainer>
        ))}
      </Box>
    </SectionWrapper>
  );
};

export default PricesSection;
