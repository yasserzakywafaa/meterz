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

  // FAQ data for schema
  const faqData: FAQItem[] = useMemo(
    () => [
      {
        question: "What file formats does Meterz support?",
        answer:
          "Meterz supports AutoCAD DWG and DXF files. You can upload individual files or ZIP archives containing multiple drawings. The system processes them and extracts quantities for concrete, steel, and other materials.",
      },
      {
        question: "What does the AI actually do?",
        answer:
          "Meterz uses AI for two key tasks: generating SMM-compliant descriptions for your BOQ line items, and filling unit rates based on your configured price sources and resource library. You review and accept each suggestion before it's applied.",
      },
      {
        question: "How does the team workspace work?",
        answer:
          "When you sign up, you create a workspace for your company or team. You get a join code you can share with colleagues — they enter the code to join your workspace. Everyone in the workspace sees the same projects and can collaborate on BOQs.",
      },
      {
        question: "Can I process multiple drawings at once?",
        answer:
          "Yes. Upload a ZIP archive or select multiple DWG/DXF files, and Meterz will process them all and aggregate quantities across every drawing into a single BOQ. You can track progress with real-time processing logs.",
      },
      {
        question: "What export formats are available?",
        answer:
          "Meterz offers three export options: a standard Excel spreadsheet, a detailed Tender Pack with extended information, and a professional PDF. All formats include itemized quantities, descriptions, rates, and amounts — ready for tender submission.",
      },
      {
        question:
          "What currencies and measurement standards are supported?",
        answer:
          "You can set your project currency to EGP, USD, EUR, or GBP. For AI descriptions, you can choose between SMM standards like NRM2 or CESMM4. The system uses your project's country, region, and discipline to generate context-aware outputs.",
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
      title="Meterz: AI-Powered Tendering & BOQ Platform for Teams"
      className="features-page"
      isLoading={isFetching}
    >
      {/* Above the fold - Main value proposition */}
      <HeroSection />

      {/* Social proof - Quick stats */}
      <TrustBadgesSection />

      {/* Pain points vs benefits */}
      <ProblemSolutionSection />

      {/* 4-step process explanation */}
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
