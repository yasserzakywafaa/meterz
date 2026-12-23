import { NotFound } from "@yasserzakywafaa/client-core/web/errors";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { routes } from "src/application/routes";
import Page from "src/components/shared/Page/Page";
import { Scene } from "src/components/shared/Scene";

/** client-core's 404 page over the "missing" scene, laid out like the other page heads. */
const NotFoundPage = () => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();

  return (
    <Page title={t("notFound.pageTitle")} noIndex fullWidth>
      <NotFound
        text={{
          title: t("notFound.title"),
          body: t("notFound.body"),
          home: t("notFound.goToMain"),
        }}
        layout="behind"
        buttonLook="theme"
        illustration={<Scene name="missing" />}
        slotProps={{
          title: { variant: "h1" },
          homeButton: {
            component: Link,
            to: localizedPath(routes.features),
            size: "large",
          },
        }}
      />
    </Page>
  );
};

export default NotFoundPage;
