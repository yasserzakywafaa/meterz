import HowItWorksContent from "src/components/shared/HowItWorks/HowItWorksContent";
import Page from "src/components/shared/Page/Page";
import { routes } from "src/application/routes";
import { useTranslation } from "react-i18next";

const HowItWorksPage = () => {
  const { t } = useTranslation("page");

  return (
    <Page
      title={t("howItWorks.pageTitle")}
      className="how-it-works-page"
      fullWidth
      seo={{
        description: t("howItWorks.overview.description"),
        segment: routes.howItWorks,
      }}
    >
      <HowItWorksContent publicPage />
    </Page>
  );
};

export default HowItWorksPage;
