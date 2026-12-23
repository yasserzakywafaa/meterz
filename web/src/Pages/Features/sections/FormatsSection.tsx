import { useTranslation } from "react-i18next";
import { Fact, FactList, SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";

const FormatsSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="formats" background="paper">
      <SectionTitle title={t("features.formats.title")} subtitle={t("features.formats.subtitle")} scene="files" />
      <FactList items={t("features.formats.items", { returnObjects: true }) as Fact[]} />
    </SectionWrapper>
  );
};

export default FormatsSection;
