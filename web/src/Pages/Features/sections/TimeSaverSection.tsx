import { Button, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { routes } from "src/application/routes";
import { SectionWrapper } from "src/components/shared/LandingSections";
import { TimeSaver } from "src/components/shared/TimeSaver";
import { trackEvent } from "src/shared/utils/ga4";

/** What the reader would save, by their own numbers. */
const TimeSaverSection = () => {
  const { t } = useTranslation("page");
  return (
    <SectionWrapper id="time-saver">
      <Typography variant="h2">{t("features.saver.title")}</Typography>
      <Typography sx={{ mt: 2, mb: 4, color: "text.secondary", fontSize: "1.0625rem", maxWidth: "62ch" }}>{t("features.saver.body")}</Typography>
      <TimeSaver />
      <Button component={RouterLink} to={routes.demo} variant="contained" size="large" sx={{ mt: 3 }} onClick={() => trackEvent("cta_click", { cta: "try_demo", source: "time_saver" })}>
        {t("features.saver.cta")}
      </Button>
    </SectionWrapper>
  );
};

export default TimeSaverSection;
