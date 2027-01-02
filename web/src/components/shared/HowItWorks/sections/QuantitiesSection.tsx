import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { Fact, FactList, SectionTitle, SectionWrapper } from "src/components/shared/LandingSections";
import { ConceptExplainer } from "../components";

/** What the three words beside every number mean, and which files can be uploaded. */
const QuantitiesSection = () => {
  const { t } = useTranslation("page");
  const at = "howItWorks.quantities";
  return (
    <SectionWrapper id="quantities" background="paper" spacing="compact">
      <SectionTitle title={t(`${at}.title`)} subtitle={t(`${at}.subtitle`)} titleVariant="h3" />
      <FactList items={t(`${at}.stands`, { returnObjects: true }) as Fact[]} />
      <Box sx={{ mt: 2 }}>
        {["measuring", "partial"].map((key) => (
          <ConceptExplainer key={key} title={t(`${at}.${key}.title`)}>
            {t(`${at}.${key}.body`)}
          </ConceptExplainer>
        ))}
      </Box>
      <Typography variant="h5" component="h3" sx={{ mt: 5, mb: 1 }}>
        {t(`${at}.upload`)}
      </Typography>
      <Typography sx={{ mb: 2.5, color: "text.secondary", maxWidth: "62ch" }}>{t(`${at}.tip`)}</Typography>
      {/* The same list as on the home page, so the supported formats are stated in one place. */}
      <FactList items={t("features.formats.items", { returnObjects: true }) as Fact[]} />
    </SectionWrapper>
  );
};

export default QuantitiesSection;
