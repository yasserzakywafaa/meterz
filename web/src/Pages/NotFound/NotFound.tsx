import { Button, Typography } from "@mui/material";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { routes } from "src/application/routes";
import Page from "src/components/shared/Page/Page";
import { SceneHead } from "src/components/shared/Scene";

const NotFoundPage = () => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();

  return (
    <Page title={t("notFound.pageTitle")} fullWidth>
      <SceneHead scene="missing" minHeight={520}>
        <Typography variant="h1">{t("notFound.title")}</Typography>
        <Button component={Link} to={localizedPath(routes.features)} size="large" variant="contained" sx={{ mt: 4 }}>
          {t("notFound.goToMain")}
        </Button>
      </SceneHead>
    </Page>
  );
};

export default NotFoundPage;
