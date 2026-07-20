import { Container } from "@mui/material";
import HowItWorksContent from "src/components/shared/HowItWorks/HowItWorksContent";
import Page from "src/components/shared/Page/Page";
import { useTranslation } from "react-i18next";

const HowItWorksPage = () => {
  const { t } = useTranslation("page");

  return (
    <Page title={t("howItWorks.pageTitle")} className="how-it-works-page">
      <Container sx={{ pt: 4, pb: 4 }}>
        <HowItWorksContent />
      </Container>
    </Page>
  );
};

export default HowItWorksPage;
