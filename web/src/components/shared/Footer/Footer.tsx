import { Box, Container, Link, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useNow } from "src/shared/hooks/useNow";
import Logo from "../Logo";

const Footer = () => {
  const { t } = useTranslation("common");
  const now = useNow();
  const localizedPath = useLocalizedPath();

  const columns = [
    {
      title: t("footer.product"),
      links: [
        { label: t("nav.features"), to: localizedPath(routes.features) },
        { label: t("nav.demo"), to: routes.demo },
        { label: t("nav.howItWorks"), to: localizedPath(routes.howItWorks) },
        { label: t("nav.pricing"), to: localizedPath(routes.pricing) },
      ],
    },
    {
      title: t("footer.company"),
      links: [
        { label: t("nav.blog"), to: localizedPath(routes.blog) },
        { label: t("nav.contact"), to: localizedPath(routes.contact) },
        { label: t("footer.privacyPolicy"), to: localizedPath(routes.privacyPolicy) },
        { label: t("footer.termsAndConditions"), to: localizedPath(routes.termsAndConditions) },
      ],
    },
  ];

  return (
    <Box component="footer" sx={{ borderTop: 1, borderColor: "divider", bgcolor: "background.paper" }}>
      <Container maxWidth="lg" sx={{ py: { xs: 5, md: 7 } }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr 1fr", md: "minmax(0, 2fr) 1fr 1fr" },
            gap: { xs: 4, md: 6 },
          }}
        >
          <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" }, maxWidth: 400 }}>
            <Logo />
            <Typography variant="body2" sx={{ mt: 2, color: "text.secondary" }}>
              {t("footer.tagline")}
            </Typography>
          </Box>

          {columns.map((column) => (
            <Box key={column.title} component="nav" aria-label={column.title}>
              <Typography component="h2" variant="subtitle2" sx={{ mb: 1 }}>
                {column.title}
              </Typography>
              <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
                {column.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      component={RouterLink}
                      to={link.to}
                      variant="body2"
                      sx={{ display: "inline-block", py: 0.75, color: "text.secondary", "&:hover": { color: "text.primary" } }}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
        <Typography variant="caption" component="p" sx={{ mt: { xs: 4, md: 6 }, color: "text.secondary" }}>
          {t("footer.copyright")} {now.getFullYear()} Meterz
        </Typography>
      </Container>
    </Box>
  );
};

export default Footer;
