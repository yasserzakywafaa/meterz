import { getAbsoluteUrl } from "./schemaHelpers";

/**
 * Create ContactPage schema
 * Note: ContactPage is not a Google Rich Result type, but it provides structured data for SEO
 */
export const createContactPageSchema = (): object => {
  const contactUrl = getAbsoluteUrl("/contact");

  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: "Contact Us",
    description:
      "Contact the Meterz team about quantity takeoff, bills of quantities and your account.",
    url: contactUrl,
    mainEntity: {
      "@type": "Organization",
      name: "Meterz",
      url: getAbsoluteUrl(""),
    },
  };
};
