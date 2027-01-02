import { useTranslation } from "react-i18next";

import { Fact, FactList, SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";

/** What to take away from a takeoff, and where it can go. */
const BoqSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="boq" background="paper" spacing="compact">
      <SectionTitle title={t("howItWorks.boq.title")} subtitle={t("howItWorks.boq.subtitle")} titleVariant="h3" />
      <FactList items={t("howItWorks.boq.items", { returnObjects: true }) as Fact[]} />
    </SectionWrapper>
  );
};

export default BoqSection;
