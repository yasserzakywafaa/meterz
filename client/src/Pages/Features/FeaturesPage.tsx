import "./FeaturesPage.scss";

import {
  FAQItem,
  createFAQPageSchema,
  createOrganizationSchemaForSite,
  createSoftwareApplicationSchema,
  useSchemaOrg,
} from "src/shared/utils/schemaOrg";
import {
  FAQSection,
  FeaturesGridSection,
  FinalCTASection,
  HeroSection,
  HowItWorksSection,
  ProblemSolutionSection,
  TestimonialsSection,
  TrustBadgesSection,
} from "./sections";

import Page from "src/components/shared/Page/Page";
import { Testimonial } from "src/shared/types/types";
import { routes } from "src/application/routes";
import { testimonials } from "src/shared/mockedData/Testimonials";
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

  const testimonialsData: Testimonial[] = useMemo(() => testimonials, []);

  const aggregateRating = useMemo(() => {
    const totalReviews = testimonialsData.length;
    const averageRating =
      testimonialsData.reduce(
        (acc, testimonial) => acc + testimonial.rating,
        0,
      ) / totalReviews;
    return {
      ratingValue: averageRating,
      reviewCount: totalReviews,
    };
  }, [testimonialsData]);

  const organizationSchema = useMemo(
    () => createOrganizationSchemaForSite(aggregateRating),
    [aggregateRating],
  );
  const softwareApplicationSchema = useMemo(
    () => createSoftwareApplicationSchema(aggregateRating, testimonials),
    [aggregateRating, testimonials],
  );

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
      isLoading={isFetching}
      seo={{
        description: t("features.heroSubheadline"),
        segment: routes.features,
      }}
    >
      <HeroSection />
      <TrustBadgesSection />
      <ProblemSolutionSection />
      <HowItWorksSection />
      <FeaturesGridSection />
      <TestimonialsSection />
      <FAQSection />
      <FinalCTASection />
    </Page>
  );
};

export default FeaturesPage;
