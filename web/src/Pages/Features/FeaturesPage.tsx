import {
  FAQItem,
  createFAQPageSchema,
  createOrganizationSchemaForSite,
  createSoftwareApplicationSchema,
  useSchemaOrg,
} from "src/shared/utils/schemaOrg";
import {
  CompareSection,
  DescribeSection,
  ExportSection,
  FAQSection,
  FinalCTASection,
  FormatsSection,
  HeroSection,
  MeasureSection,
  TimeSaverSection,
} from "./sections";

import Page from "src/components/shared/Page/Page";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";

const FeaturesPage = () => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();
  const {
    store: {
      state: { isFetching },
    },
  } = useApplicationContext();

  const organizationSchema = useMemo(() => createOrganizationSchemaForSite(), []);
  const softwareApplicationSchema = useMemo(() => createSoftwareApplicationSchema(), []);

  const faqData: FAQItem[] = useMemo(() => {
    const items = t("features.faq.items", { returnObjects: true }) as Array<{
      question: string;
      answer: string;
    }>;
    return items.map((item) => ({
      question: item.question,
      answer: item.answer,
    }));
  }, [t]);

  const faqSchema = useMemo(() => {
    return createFAQPageSchema(faqData, localizedPath(routes.features));
  }, [faqData, localizedPath]);

  useSchemaOrg(organizationSchema, "organization-schema");
  useSchemaOrg(softwareApplicationSchema, "software-application-schema");
  useSchemaOrg(faqSchema, "faq-page-schema");

  return (
    <Page
      title={t("features.pageTitle")}
      className="features-page"
      fullWidth
      isLoading={isFetching}
      seo={{
        description: t("features.heroSubheadline"),
        segment: routes.features,
      }}
    >
      <HeroSection />
      <FormatsSection />
      <TimeSaverSection />
      <MeasureSection />
      <ExportSection />
      <CompareSection />
      <DescribeSection />
      <FAQSection />
      <FinalCTASection />
    </Page>
  );
};

export default FeaturesPage;
