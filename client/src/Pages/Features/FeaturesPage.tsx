import "./FeaturesPage.scss";

import {
  FAQItem,
  createFAQPageSchema,
  createOrganizationSchemaForSite,
  createSoftwareApplicationSchema,
  useSchemaOrg,
} from "src/shared/utils/schemaOrg";
// Import all landing page sections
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

const FeaturesPage = () => {
  const {
    store: {
      state: { isFetching },
    },
  } = useApplicationContext();

  // Testimonials data for reviews
  const testimonialsData: Testimonial[] = useMemo(() => testimonials, []);

  // Calculate aggregate rating (all testimonials are 5 stars)
  const aggregateRating = useMemo(() => {
    const totalReviews = testimonialsData.length;
    const averageRating =
      testimonialsData.reduce(
        (acc, testimonial) => acc + testimonial.rating,
        0
      ) / totalReviews;
    return {
      ratingValue: averageRating,
      reviewCount: totalReviews,
    };
  }, [testimonialsData]);

  // Generate Organization and SoftwareApplication schemas with ratings and reviews
  const organizationSchema = useMemo(
    () => createOrganizationSchemaForSite(aggregateRating),
    [aggregateRating]
  );
  const softwareApplicationSchema = useMemo(
    () => createSoftwareApplicationSchema(aggregateRating, testimonials),
    [aggregateRating, testimonials]
  );

  // FAQ data for schema - construction-focused questions
  const faqData: FAQItem[] = useMemo(
    () => [
      {
        question: "What is Metriz?",
        answer:
          "Metriz is an AI-powered quantity takeoff tool that automatically extracts BOQ (Bill of Quantities) from DWG and DXF construction drawings.",
      },
      {
        question: "What file formats are supported?",
        answer:
          "Metriz supports AutoCAD DWG and DXF files from all modern versions (2007-2024). You can upload individual files or ZIP archives for bulk processing.",
      },
      {
        question: "How accurate is the AI extraction?",
        answer:
          "Our AI achieves 95%+ accuracy for standard structural drawings, identifying concrete elements, reinforcement, and quantities based on industry-standard annotation patterns.",
      },
      {
        question: "Can I process multiple drawings at once?",
        answer:
          "Yes! Our bulk upload feature lets you process hundreds of drawings simultaneously, aggregating quantities across all drawings into a single comprehensive BOQ.",
      },
      {
        question: "Do I need a credit card to try Metriz?",
        answer:
          "No credit card required. Start with our Free plan which includes 4 projects. Upgrade anytime when you need more capacity.",
      },
      {
        question: "What export formats are available?",
        answer:
          "Metriz exports your Bill of Quantities in professional formats including Excel (XLSX) and PDF, ready for tender submission or cost estimation.",
      },
    ],
    []
  );

  // Generate FAQ schema
  const faqSchema = useMemo(() => {
    return createFAQPageSchema(faqData, routes.features);
  }, [faqData]);

  // Inject Schema.org structured data
  useSchemaOrg(organizationSchema, "organization-schema");
  useSchemaOrg(softwareApplicationSchema, "software-application-schema");
  useSchemaOrg(faqSchema, "faq-page-schema");

  return (
    <Page
      title="Metriz: AI-Powered BOQ from DWG Files"
      className="features-page"
      isLoading={isFetching}
    >
      {/* Above the fold - Main value proposition */}
      <HeroSection />

      {/* Social proof - Quick stats */}
      <TrustBadgesSection />

      {/* Pain points vs benefits */}
      <ProblemSolutionSection />

      {/* 3-step process explanation */}
      <HowItWorksSection />

      {/* Key features grid */}
      <FeaturesGridSection />

      {/* Customer testimonials */}
      <TestimonialsSection />

      {/* FAQ accordion */}
      <FAQSection />

      {/* Final conversion CTA */}
      <FinalCTASection />
    </Page>
  );
};

export default FeaturesPage;
