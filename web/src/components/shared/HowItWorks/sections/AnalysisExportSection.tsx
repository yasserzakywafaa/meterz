import { Typography } from "@mui/material";
import { FactList, SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { useTranslation } from "react-i18next";

const AnalysisExportSection = () => {
  const { t } = useTranslation("page");
  const facts = (keys: string[], title = "", description = "Desc") =>
    keys.map((key) => ({
      title: t(`howItWorks.analysisExport.${key}${title}`),
      description: t(`howItWorks.analysisExport.${key}${description}`),
    }));

  return (
    <SectionWrapper id="analysis-export" background="paper" spacing="compact">
      <SectionTitle
        title={t("howItWorks.analysisExport.title")}
        subtitle={t("howItWorks.analysisExport.subtitle")}
        titleVariant="h3"
      />
      <Typography variant="h5" component="h3" sx={{ mb: 1 }}>
        {t("howItWorks.analysisExport.financialAdvisor")}
      </Typography>
      <Typography sx={{ color: "text.secondary", mb: 2 }}>
        {t("howItWorks.analysisExport.financialAdvisorIntro")}
      </Typography>
      <FactList items={facts(["financialSummary", "paretoAnalysis"])} />
      <ConceptExplainer title={t("howItWorks.analysisExport.paretoExplainer.title")}>
        {t("howItWorks.analysisExport.paretoExplainer.body")}
      </ConceptExplainer>
      <Typography variant="h5" component="h3" sx={{ mt: 5, mb: 2 }}>
        {t("howItWorks.analysisExport.exportFormats")}
      </Typography>
      <FactList items={facts(["excel", "tenderPack", "pdf"], "Title", "Description")} />
      <InfoCallout variant="pro-tip">{t("howItWorks.analysisExport.proTip")}</InfoCallout>
    </SectionWrapper>
  );
};

export default AnalysisExportSection;
