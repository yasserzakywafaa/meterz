import { ArrowForward } from "@mui/icons-material";
import { Box, Typography, useMediaQuery, useTheme } from "@mui/material";
import { SectionWrapper, SectionTitle } from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";
import { Trans, useTranslation } from "react-i18next";

const SmartMapperSection = () => {
  const { t } = useTranslation("page");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const usageSteps = t("howItWorks.smartMapper.usageSteps", {
    returnObjects: true,
  }) as string[];

  return (
    <SectionWrapper id="smart-mapper" background="alternate" spacing="compact">
      <SectionTitle
        title={t("howItWorks.smartMapper.title")}
        subtitle={t("howItWorks.smartMapper.subtitle")}
        titleVariant="h3"
      />
      <Box
        sx={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          gap: 2,
          alignItems: "stretch",
          mb: 4,
        }}
      >
        <Box
          sx={{
            flex: 1,
            p: 2.5,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
            bgcolor: "background.paper",
          }}
        >
          <Typography
            variant="overline"
            sx={{ color: "text.secondary", fontWeight: 700, letterSpacing: 1 }}
          >
            {t("howItWorks.smartMapper.beforeLabel")}
          </Typography>
          <Typography variant="body2" sx={{ mt: 1, fontFamily: "monospace" }}>
            {t("howItWorks.smartMapper.beforeExample")}
          </Typography>
        </Box>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: primaryColor,
          }}
        >
          <ArrowForward
            sx={{
              fontSize: 28,
              transform: isMobile ? "rotate(90deg)" : "none",
            }}
          />
        </Box>

        <Box
          sx={{
            flex: 1,
            p: 2.5,
            border: "2px solid",
            borderColor: primaryColor,
            borderRadius: 1,
            bgcolor: "background.paper",
          }}
        >
          <Typography
            variant="overline"
            sx={{ color: primaryColor, fontWeight: 700, letterSpacing: 1 }}
          >
            {t("howItWorks.smartMapper.afterLabel")}
          </Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t("howItWorks.smartMapper.afterExample")}
          </Typography>
        </Box>
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.smartMapper.howToUse")}
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {usageSteps.map((step, i) => (
          <Box component="li" key={i} sx={{ mb: 1.5, pl: 1 }}>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                lineHeight: 1.7,
              }}
            >
              {step}
            </Typography>
          </Box>
        ))}
      </Box>
      <ConceptExplainer title={t("howItWorks.smartMapper.nrmVsCesmm.title")}>
        <Trans
          i18nKey="howItWorks.smartMapper.nrmVsCesmm.body"
          ns="page"
          components={{ strong: <strong /> }}
        />
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">
        {t("howItWorks.smartMapper.proTip")}
      </InfoCallout>
      <InfoCallout variant="note">
        {t("howItWorks.smartMapper.note")}
      </InfoCallout>
    </SectionWrapper>
  );
};

export default SmartMapperSection;
