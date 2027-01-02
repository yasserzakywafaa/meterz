import { useTranslation } from "react-i18next";

import { FAQAccordion, FAQItem, SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";

const QuestionsSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="questions" background="paper" spacing="compact">
      <SectionTitle title={t("howItWorks.questions.title")} titleVariant="h3" />
      <FAQAccordion items={t("howItWorks.questions.items", { returnObjects: true }) as FAQItem[]} />
    </SectionWrapper>
  );
};

export default QuestionsSection;
