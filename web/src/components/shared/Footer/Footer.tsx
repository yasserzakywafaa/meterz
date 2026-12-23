import "./Footer.scss";

import Logo, { LogoComponentEnum } from "../Logo";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import { Divider } from "@mui/material";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Trans, useTranslation } from "react-i18next";

import { defaultBackDropFilterBlur } from "src/application/shared/themes";
import { routes } from "src/application/routes";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useNavigate } from "react-router-dom";
import { useNow } from "src/shared/hooks/useNow";

const Footer = () => {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const now = useNow();
  const localizedPath = useLocalizedPath();

  const handleFooterLinkItemClick =
    (route: string) =>
    (event: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => {
      event.preventDefault();
      navigate(localizedPath(route));
    };

  return (
    <Container
      className="footer"
      sx={{
        gap: { xs: 4, sm: 8 },
        p: { xs: 2, sm: 2 },
        textAlign: { sm: "center", md: "left" },
        backdropFilter: defaultBackDropFilterBlur,
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between"
        }}>
        <Box
          sx={{
            mb: { xs: 3, sm: 0 },
            paddingRight: { sm: "1rem" }
          }}>
          <Typography variant="body1">
            <Trans
              t={t}
              i18nKey="footer.taglineIntro"
              components={{ brand: <span className="bold" /> }}
            />
          </Typography>

          <Typography variant="body1">{t("footer.taglineAudience")}</Typography>

          <Typography variant="body1">{t("footer.taglineScale")}</Typography>

          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              my: 6,
              justifyContent: { xs: "flex-start", sm: "space-between" },
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { xs: "center", sm: "flex-start" }
            }}>
            <Box sx={{
              my: { xs: 6, sm: 0 }
            }}>
              <Logo
                component={LogoComponentEnum.IMAGE}
                style={{
                  width: "180px",
                }}
              />
            </Box>

            <Box
              sx={{
                display: "flex",
                justifyContent: { xs: "center", sm: "space-between" },
                alignItems: "flex-start",
                flexWrap: "wrap",
                textAlign: "left",
                marginY: { xs: 0 },
                gap: { xs: 8, sm: 20 }
              }}>
              {/* PRODUCT */}
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-start",
                  gap: 1,
                }}
              >
                <Typography component="h2" variant="h5">
                  {t("footer.product")}
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.features)}
                    onClick={handleFooterLinkItemClick(routes.features)}
                  >
                    {t("nav.features")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={routes.demo}
                    onClick={(event) => {
                      event.preventDefault();
                      navigate(routes.demo);
                    }}
                  >
                    {t("nav.demo")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.howItWorks)}
                    onClick={handleFooterLinkItemClick(routes.howItWorks)}
                  >
                    {t("nav.howItWorks")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.pricing)}
                    onClick={handleFooterLinkItemClick(routes.pricing)}
                  >
                    {t("nav.pricing")}
                  </Link>
                </Typography>
              </Box>

              {/* COMPANY */}
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 1,
                }}
              >
                <Typography component="h2" variant="h5">
                  {t("footer.company")}
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.blog)}
                    onClick={handleFooterLinkItemClick(routes.blog)}
                  >
                    {t("nav.blog")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.contact)}
                    onClick={handleFooterLinkItemClick(routes.contact)}
                  >
                    {t("nav.contact")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.privacyPolicy)}
                    onClick={handleFooterLinkItemClick(routes.privacyPolicy)}
                  >
                    {t("footer.privacyPolicy")}
                  </Link>
                </Typography>

                <Typography variant="subtitle2">
                  <Link
                    href={localizedPath(routes.termsAndConditions)}
                    onClick={handleFooterLinkItemClick(
                      routes.termsAndConditions,
                    )}
                  >
                    {t("footer.termsAndConditions")}
                  </Link>
                </Typography>
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
      <Divider sx={{ my: 4 }} />
      <Box
        sx={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <Box
          sx={{
            display: "flex",
            justifyContent: "center",
            alignContent: "center"
          }}>
          <Link
            href={localizedPath(routes.privacyPolicy)}
            onClick={handleFooterLinkItemClick(routes.privacyPolicy)}
            sx={{
              color: "text.secondary",
              pt: "5px"
            }}>
            {t("footer.privacyPolicy")}
          </Link>

          <Divider
            variant="middle"
            orientation="vertical"
            sx={{ width: "3px", height: "20px", mx: 1 }}
          />

          <Link
            href={localizedPath(routes.termsAndConditions)}
            onClick={handleFooterLinkItemClick(routes.termsAndConditions)}
            sx={{
              color: "text.secondary",
              pt: "5px"
            }}>
            {t("footer.termsAndConditions")}
          </Link>
        </Box>

        <Box
          sx={{
            mt: 1,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            alignContent: "center"
          }}>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mx: 1
            }}>
            {`${t("footer.copyright")} `}
            <Link href={localizedPath(routes.features)}>Meterz</Link>&nbsp;
            {now.getFullYear()}
          </Typography>
        </Box>
      </Box>
    </Container>
  );
};

export default Footer;
