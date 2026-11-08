import { Description, PictureAsPdf, TableChart } from "@mui/icons-material";
import { Box, Grid, Typography } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FeatureCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { useTranslation } from "react-i18next";

const AnalysisExportSection = () => {
  const { t } = useTranslation("page");

  return (
    <SectionWrapper id="analysis-export" background="alternate" spacing="compact">
      <SectionTitle
        title={t("howItWorks.analysisExport.title")}
        subtitle={t("howItWorks.analysisExport.subtitle")}
        titleVariant="h3"
      />
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.analysisExport.financialAdvisor")}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2,
          lineHeight: 1.7,
        }}
      >
        {t("howItWorks.analysisExport.financialAdvisorIntro")}
      </Typography>
      <Box component="ul" sx={{ pl: 2.5, mb: 3 }}>
        <Box component="li" sx={{ mb: 1.5 }}>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              lineHeight: 1.7,
            }}
          >
            <strong>{t("howItWorks.analysisExport.financialSummary")}</strong> —{" "}
            {t("howItWorks.analysisExport.financialSummaryDesc")}
          </Typography>
        </Box>
        <Box component="li" sx={{ mb: 1.5 }}>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              lineHeight: 1.7,
            }}
          >
            <strong>{t("howItWorks.analysisExport.paretoAnalysis")}</strong> —{" "}
            {t("howItWorks.analysisExport.paretoAnalysisDesc")}
          </Typography>
        </Box>
      </Box>
      <ConceptExplainer title={t("howItWorks.analysisExport.paretoExplainer.title")}>
        {t("howItWorks.analysisExport.paretoExplainer.body")}
      </ConceptExplainer>
      <Typography variant="h6" sx={{ fontWeight: 600, mt: 5, mb: 2 }}>
        {t("howItWorks.analysisExport.exportFormats")}
      </Typography>
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<TableChart />}
            title={t("howItWorks.analysisExport.excelTitle")}
            description={t("howItWorks.analysisExport.excelDescription")}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<Description />}
            title={t("howItWorks.analysisExport.tenderPackTitle")}
            description={t("howItWorks.analysisExport.tenderPackDescription")}
            variant="highlighted"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <FeatureCard
            icon={<PictureAsPdf />}
            title={t("howItWorks.analysisExport.pdfTitle")}
            description={t("howItWorks.analysisExport.pdfDescription")}
          />
        </Grid>
      </Grid>
      <InfoCallout variant="pro-tip">
        {t("howItWorks.analysisExport.proTip")}
      </InfoCallout>
    </SectionWrapper>
  );
};

export default AnalysisExportSection;
