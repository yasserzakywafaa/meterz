import { Grid, Typography } from "@mui/material";
import {
  createBreadcrumbSchema,
  createContactPageSchema,
  createOrganizationSchemaForSite,
  useSchemaOrg,
} from "src/shared/utils/schemaOrg";

import ContactForm from "./features/ContactForm";
import ContactMap from "./features/ContactMap";
import Page from "src/components/shared/Page/Page";
import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useContactContext } from "./store/Provider";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

const ContactPage = () => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();
  const {
    store: {
      state: { isFetching },
    },
  } = useContactContext();

  // Generate ContactPage schema for SEO
  const contactPageSchema = useMemo(() => createContactPageSchema(), []);

  // Generate Organization schema with contact information
  const organizationSchema = useMemo(
    () => createOrganizationSchemaForSite(),
    [],
  );

  // Generate Breadcrumb schema
  const breadcrumbSchema = useMemo(() => {
    const breadcrumbs = [
      { name: t("contact.breadcrumbHome"), url: localizedPath(routes.features) },
      { name: t("contact.breadcrumbContact"), url: localizedPath(routes.contact) },
    ];
    return createBreadcrumbSchema(breadcrumbs);
  }, [t, localizedPath]);

  // Inject Schema.org structured data
  useSchemaOrg(contactPageSchema, "contact-page-schema");
  useSchemaOrg(organizationSchema, "contact-organization-schema");
  useSchemaOrg(breadcrumbSchema, "contact-breadcrumb-schema");

  return (
    <Page
      title={t("contact.pageTitle")}
      className="contact-page"
      isLoading={isFetching}
      seo={{
        description: t("contact.intro"),
        segment: routes.contact,
      }}
    >
      <>
        <Typography variant="h1">{t("contact.title")}</Typography>
        <Typography sx={{ mt: 2, mb: 5, color: "text.secondary", fontSize: "1.125rem" }}>
          {t("contact.intro")}
        </Typography>

        <Grid container spacing={5}>
          <Grid size={{ xs: 12, md: 6 }}>
            <ContactForm />
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <ContactMap />
          </Grid>
        </Grid>
      </>
    </Page>
  );
};

export default ContactPage;
