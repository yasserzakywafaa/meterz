import { createAppI18n } from "@yasserzakywafaa/client-core/web/i18n";

import enCommon from "./locales/en/common.json";
import enAuth from "./locales/en/auth.json";
import enDashboard from "./locales/en/dashboard.json";
import enPage from "./locales/en/page.json";
import arCommon from "./locales/ar/common.json";
import arAuth from "./locales/ar/auth.json";
import arDashboard from "./locales/ar/dashboard.json";
import arPage from "./locales/ar/page.json";
import deCommon from "./locales/de/common.json";
import deAuth from "./locales/de/auth.json";
import deDashboard from "./locales/de/dashboard.json";
import dePage from "./locales/de/page.json";
import frCommon from "./locales/fr/common.json";
import frAuth from "./locales/fr/auth.json";
import frDashboard from "./locales/fr/dashboard.json";
import frPage from "./locales/fr/page.json";

const i18n = createAppI18n({
  resources: {
    en: { common: enCommon, auth: enAuth, dashboard: enDashboard, page: enPage },
    ar: { common: arCommon, auth: arAuth, dashboard: arDashboard, page: arPage },
    de: { common: deCommon, auth: deAuth, dashboard: deDashboard, page: dePage },
    fr: { common: frCommon, auth: frAuth, dashboard: frDashboard, page: frPage },
  },
  namespaces: ["common", "auth", "dashboard", "page"],
});

export default i18n;
