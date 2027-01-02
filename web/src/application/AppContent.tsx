import "./App.scss";

import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { lazy, useEffect, useMemo } from "react";

import { Analytics } from "@yasserzakywafaa/client-core/web/analytics";
import { CssBaseline } from "@mui/material";
import { getGa4Options } from "src/shared/utils/ga4";
import CookiePolicy from "src/components/shared/CookiePolicy/CookiePolicy";
import Ga4PageView from "src/components/analytics/Ga4PageView";
import Ga4ScrollDepth from "src/components/analytics/Ga4ScrollDepth";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { LoaderVariantEnum } from "src/shared/types/types";
import { Notification } from "src/components/shared/Notification/Notification";
import NotFoundPage from "../Pages/NotFound/NotFound";
import ProtectedRoute from "./ProtectedRoute";
import { ThemeProvider } from "@mui/material/styles";
import { createAppTheme } from "./shared/themes";
import { hasAdminRights } from "src/shared/utils/getUserRoles";
import { ALL_PUBLIC_SEGMENTS, isPrerenderedPath, isPrivatePath, routes } from "./routes";
import { useApplicationContext } from "./store/Provider";
import { ColorSchemeSync } from "./ColorSchemeSync";
import APP_CONSTANTS from "./shared/app_constants";
import { DEFAULT_THEME_PREFERENCE } from "./store/state";
import { ErrorBoundary } from "src/components/shared/ErrorBoundary";
import {
  LocaleLayout,
  LocaleProvider,
  useAppDirection,
} from "@yasserzakywafaa/client-core/web/i18n";
import i18n from "src/i18n/init";

const FeaturesPage = lazy(() => import("../Pages/Features/FeaturesPage"));
const PricingPage = lazy(() => import("../Pages/Pricing/Pricing"));

const LoginPage = lazy(() => import("../Pages/Login"));
const RegisterPage = lazy(() => import("../Pages/Register"));

const DashboardProfilePage = lazy(
  () => import("../Pages/Dashboard/DashboardProfile/DashboardProfile"),
);

const ContactPage = lazy(() => import("../Pages/Contact/Contact"));
const BlogIndexPage = lazy(() =>
  import("../Pages/Blog").then((blog) => ({ default: blog.BlogIndexPage })),
);
const BlogPostPage = lazy(() =>
  import("../Pages/Blog").then((blog) => ({ default: blog.BlogPostPage })),
);

const PaymentStatusPage = lazy(
  () => import("../Pages/PaymentStatus/PaymentStatus"),
);
const BrandPage = lazy(() => import("../Pages/Brand/Brand"));
const PrivacyPolicyPage = lazy(
  () => import("../Pages/PrivacyPolicy/PrivacyPolicy"),
);
const TermsAndConditionsPage = lazy(
  () => import("../Pages/TermsAndConditions/TermsAndConditions"),
);

const DashboardLayout = lazy(
  () => import("./layouts/DashboardLayout/DashboardLayout"),
);
const DashboardOverviewPage = lazy(
  () => import("../Pages/Dashboard/DashboardOverview/DashboardOverview"),
);
const DashboardProjectsPage = lazy(
  () => import("../Pages/Dashboard/DashboardProjects/DashboardProjects"),
);
const DashboardProjectPage = lazy(
  () => import("../Pages/Dashboard/DashboardProject/DashboardProject"),
);

const DashboardNewTakeoffPage = lazy(
  () => import("../Pages/Dashboard/DashboardNewTakeoff/DashboardNewTakeoff"),
);

const SharedTakeoffPage = lazy(() => import("../Pages/SharedTakeoff/SharedTakeoff"));
const DemoPage = lazy(() => import("../Pages/Demo/Demo"));

const HowItWorksPage = lazy(() => import("../Pages/HowItWorks/HowItWorks"));

const HowItWorksContent = lazy(
  () => import("../components/shared/HowItWorks/HowItWorksContent"),
);

const WorkspaceOnboardingPage = lazy(
  () => import("../Pages/Onboarding/WorkspaceOnboarding"),
);
const DashboardWorkspacePage = lazy(
  () => import("../Pages/Dashboard/DashboardWorkspace/DashboardWorkspace"),
);

const DashboardMarketPricesPage = lazy(
  () => import("../Pages/Dashboard/DashboardMarketPrices/DashboardMarketPrices"),
);

const DashboardSteelRulesPage = lazy(
  () =>
    import("../Pages/Dashboard/Admin/DashboardSteelRules/DashboardSteelRules"),
);

const DashboardAdminUsersPage = lazy(
  () =>
    import("../Pages/Dashboard/Admin/DashboardAdminUsers/DashboardAdminUsers"),
);
const DashboardAdminUserPage = lazy(
  () =>
    import("../Pages/Dashboard/Admin/DashboardAdminUser/DashboardAdminUser"),
);

const AppContent = () => {
  const {
    store: { state },
    manager: { handleInitialAuthentication },
  } = useApplicationContext();
  const direction = useAppDirection();
  const theme = useMemo(() => createAppTheme(direction), [direction]);
  const { pathname } = useLocation();
  // Prerendered (public) pages render straight away, so the HTML hydrates
  // as is; the app pages wait for the signed-in user as before.
  const isWaitingForUser =
    state.isFetchingUserInfo && !isPrerenderedPath(pathname);

  useEffect(() => {
    handleInitialAuthentication();
  }, []);

  return (
    <ThemeProvider
      theme={theme}
      defaultMode={DEFAULT_THEME_PREFERENCE}
      modeStorageKey={APP_CONSTANTS.DESIGN.LOCAL_STORAGE_APP_THEME}
    >
      <ColorSchemeSync preference={state.themePreference} />
      <CssBaseline />
      {!isPrivatePath(pathname) && <Analytics {...getGa4Options()} />}
      <Notification />

      {isWaitingForUser && <LoaderSpinner variant={LoaderVariantEnum.Dots} />}

      {!isWaitingForUser && (
        <LocaleProvider publicSegments={ALL_PUBLIC_SEGMENTS} i18n={i18n}>
          {!isPrivatePath(pathname) && (
            <>
              <Ga4PageView />
              <Ga4ScrollDepth />
            </>
          )}
          {/* A page that fails as a whole (not just its content) still
              leaves the app running: the next link resets it. */}
          <ErrorBoundary resetKey={pathname}>
            <Routes>
              <Route path={routes.auth.login} element={<LoginPage />} />
              <Route path={routes.auth.register} element={<RegisterPage />} />
              <Route path={routes.demo} element={<DemoPage />} />
              <Route path={routes.share(":shareId")} element={<SharedTakeoffPage />} />

              <Route
                path={routes.onboarding.workspace}
                element={
                  <ProtectedRoute>
                    <WorkspaceOnboardingPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path={routes.dashboard.base}
                element={
                  <ProtectedRoute>
                    {!state.auth.user?.workspaceId ? (
                      <Navigate to={routes.onboarding.workspace} replace />
                    ) : (
                      <DashboardLayout />
                    )}
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardOverviewPage />} />

                <Route
                  path={routes.dashboard.projects.base}
                  element={<DashboardProjectsPage />}
                />

                <Route
                  path={routes.dashboard.projects.projectById(":projectId")}
                  element={<DashboardProjectPage />}
                />

                <Route
                  path={routes.dashboard.projects.create}
                  element={<DashboardNewTakeoffPage />}
                />

                <Route
                  path={routes.dashboard.howItWorks}
                  element={<HowItWorksContent />}
                />

                <Route
                  path={routes.dashboard.workspace}
                  element={<DashboardWorkspacePage />}
                />

                <Route
                  path={routes.dashboard.marketPrices}
                  element={<DashboardMarketPricesPage />}
                />

                <Route
                  path={routes.dashboard.user.profile}
                  element={<DashboardProfilePage />}
                />

                <Route
                  path={routes.dashboard.billing.paymentStatus(":sessionId")}
                  element={<PaymentStatusPage />}
                />

                {(APP_CONSTANTS.STEEL_RULES_FOR_USERS ||
                  hasAdminRights(state.auth.user)) && (
                  <Route
                    path={routes.dashboard.steelRules}
                    element={<DashboardSteelRulesPage />}
                  />
                )}

                {state.auth.isAuthenticated &&
                  !!state.auth.user &&
                  hasAdminRights(state.auth.user) && (
                    <>
                      <Route
                        path={routes.dashboard.admin.users.base}
                        element={<DashboardAdminUsersPage />}
                      />

                      <Route
                        path={routes.dashboard.user.userById(":userId")}
                        element={<DashboardAdminUserPage />}
                      />
                    </>
                  )}
              </Route>

              <Route path="/:locale" element={<LocaleLayout i18n={i18n} />}>
                <Route index element={<FeaturesPage />} />
                <Route path={routes.pricing} element={<PricingPage />} />
                <Route path={routes.contact} element={<ContactPage />} />
                <Route path={routes.blog} element={<BlogIndexPage />} />
                <Route
                  path={`${routes.blog}/:slug`}
                  element={<BlogPostPage />}
                />
                <Route path={routes.howItWorks} element={<HowItWorksPage />} />
                <Route path={routes.brand} element={<BrandPage />} />
                <Route
                  path={routes.privacyPolicy}
                  element={<PrivacyPolicyPage />}
                />
                <Route
                  path={routes.termsAndConditions}
                  element={<TermsAndConditionsPage />}
                />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </ErrorBoundary>
          <CookiePolicy />
        </LocaleProvider>
      )}
    </ThemeProvider>
  );
};

export default AppContent;
