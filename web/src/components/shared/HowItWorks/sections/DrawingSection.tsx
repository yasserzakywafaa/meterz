import { useTranslation } from "react-i18next";

import { SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";
import TakeoffSheet from "src/components/shared/TakeoffSample/TakeoffSheet";

/** The Drawing explorer, to try on the worked example. */
const DrawingSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="drawing" spacing="compact">
      <SectionTitle title={t("howItWorks.drawing.title")} subtitle={t("howItWorks.drawing.subtitle")} titleVariant="h3" />
      <TakeoffSheet />
    </SectionWrapper>
  );
};

export default DrawingSection;
