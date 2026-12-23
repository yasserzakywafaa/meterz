import { AppBar, Container, Toolbar } from "@mui/material";
import { useLocation, useMatch, useNavigate } from "react-router-dom";

import ApplicationBarDesktopView from "./features/ApplicationBarDesktopView";
import ApplicationBarMobileView from "./features/ApplicationBarMobileView";
import { InstallAppModal } from "src/components/Modals/InstallAppModal/InstallAppModal";
import { LoginModal } from "src/components/Modals/LoginModal/LoginModal";
import { PricingModal } from "src/components/Modals/PricingModal/PricingModal";
import { RegisterModal } from "src/components/Modals/RegisterModal/RegisterModal";
import { routes } from "src/application/routes";
import { scrollToSection, useDetectScroll } from "@yasserzakywafaa/client-core/web";
import useDeviceSize from "src/shared/hooks/useDeviceSize";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { trackEvent } from "src/shared/utils/ga4";
import { useApplicationContext } from "src/application/store/Provider";
import { useLoginModalContext } from "src/components/Modals/LoginModal/store/Provider";
import { useRegisterModalContext } from "src/components/Modals/RegisterModal/store/Provider";
import { useState } from "react";

export interface PagesMatch {
  isFeaturesPage: boolean;
  isProjectsPage: boolean;
  isPricingPage: boolean;
  isContactPage: boolean;
  isHowItWorksPage: boolean;
  isDemoPage: boolean;
  isBlogPage: boolean;
  isPrivacyPolicy: boolean;
  isTermsOfService: boolean;
  isDashboardPage: boolean;
}

const ApplicationBar = () => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isInstallAppDialogOpen, setIsInstallAppDialogOpen] =
    useState<boolean>(false);

  const navigate = useNavigate();
  const location = useLocation();
  const localizedPath = useLocalizedPath();
  const { isDesktop } = useDeviceSize();
  const { isScrolledFromTop } = useDetectScroll();

  const {
    store: {
      state: { auth, isFetchingUserInfo },
    },
  } = useApplicationContext();

  const {
    store: { handleToggleLoginModal: toggleLoginModal },
  } = useLoginModalContext();

  const {
    store: { handleToggleRegisterModal: toggleRegisterModal },
  } = useRegisterModalContext();

  // Public pages render while the session is restored: account actions wait
  // for it, so a signed-in visitor isn't sent to the login modal.
  const handleToggleLoginModal = () => {
    if (!isFetchingUserInfo) toggleLoginModal();
  };
  const handleToggleRegisterModal = () => {
    if (!isFetchingUserInfo) toggleRegisterModal();
  };

  const isAppBarVisible = true;
  const pagesMatch: PagesMatch = {
    isFeaturesPage: !!useMatch({ path: "/:locale", end: true }),
    isPricingPage: !!useMatch(`/:locale/${routes.pricing}`),
    isContactPage: !!useMatch(`/:locale/${routes.contact}`),
    isHowItWorksPage: !!useMatch(`/:locale/${routes.howItWorks}`),
    isDemoPage: !!useMatch(routes.demo),
    isBlogPage: location.pathname.split("/")[2] === routes.blog,
    isPrivacyPolicy: !!useMatch(`/:locale/${routes.privacyPolicy}`),
    isTermsOfService: !!useMatch(`/:locale/${routes.termsAndConditions}`),
    isProjectsPage: !!useMatch(routes.dashboard.projects.base),
    isDashboardPage: location.pathname.startsWith(routes.dashboard.base),
  };

  const handleSetDrawer = (isOpen: boolean) => () => {
    setIsDrawerOpen(isOpen);
  };

  const handleOnMenuItemClick = (sectionId: string) => () => {
    switch (sectionId) {
      case "features":
        trackEvent("nav_click", { section: "features", source: "app_bar" });
        navigate(localizedPath(routes.features));
        break;
      case "create":
        if (isFetchingUserInfo) return;
        trackEvent("nav_click", { section: "create", source: "app_bar" });
        if (auth.user) {
          trackEvent("cta_click", { cta: "create_project", source: "app_bar" });
          navigate(routes.dashboard.projects.create);
        } else {
          trackEvent("login", { method: "modal_open", source: "app_bar_create" });
          handleToggleLoginModal();
        }
        break;
      case "pricing":
        trackEvent("nav_click", { section: "pricing", source: "app_bar" });
        navigate(localizedPath(routes.pricing));
        break;
      case "contact":
        trackEvent("nav_click", { section: "contact", source: "app_bar" });
        navigate(localizedPath(routes.contact));
        break;
      case "blog":
        trackEvent("nav_click", { section: "blog", source: "app_bar" });
        navigate(localizedPath(routes.blog));
        break;
      case "demo":
        trackEvent("nav_click", { section: "demo", source: "app_bar" });
        navigate(routes.demo);
        break;
      case "how-it-works":
        trackEvent("nav_click", { section: "how_it_works", source: "app_bar" });
        navigate(localizedPath(routes.howItWorks));
        break;
      case "install":
        trackEvent("cta_click", { cta: "install_app", source: "app_bar" });
        setIsInstallAppDialogOpen(true);
        return;
      default:
        trackEvent("nav_click", { section: sectionId, source: "app_bar" });
        scrollToSection(sectionId);
    }
    setIsDrawerOpen(false);
  };

  return (
    <>
      {isAppBarVisible && (
        <AppBar
          position="fixed"
          sx={{
            boxShadow: 0,
            bgcolor: "transparent",
            backgroundImage: "none",
            mt: 1,
            zIndex: (theme) => theme.zIndex.appBar,
          }}
        >
          <Container maxWidth="lg" className="application-bar-container">
            <Toolbar
              variant="regular"
              sx={(theme) => ({
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexShrink: 0,
                width: "100%",
                minHeight: { xs: 56, md: 64 },
                py: 1,
                backdropFilter: "blur(24px)",
                borderColor: "divider",
                ...(isDesktop && {
                  boxShadow: `0 0 1px ${theme.vars.palette.primary.dark}`,
                  ...theme.applyStyles("light", {
                    boxShadow: `0 0 1px ${theme.vars.palette.primary.light}`,
                  }),
                }),
              })}
            >
              {isDesktop ? (
                <ApplicationBarDesktopView
                  auth={auth}
                  pagesMatch={pagesMatch}
                  handleToggleLoginModal={handleToggleLoginModal}
                  handleToggleRegisterModal={handleToggleRegisterModal}
                  setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
                  handleOnMenuItemClick={handleOnMenuItemClick}
                />
              ) : (
                <ApplicationBarMobileView
                  auth={auth}
                  pagesMatch={pagesMatch}
                  isDrawerOpen={isDrawerOpen}
                  isScrolledFromTop={isScrolledFromTop}
                  handleSetDrawer={handleSetDrawer}
                  handleToggleLoginModal={handleToggleLoginModal}
                  handleToggleRegisterModal={handleToggleRegisterModal}
                  setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
                  handleOnMenuItemClick={handleOnMenuItemClick}
                />
              )}
            </Toolbar>
          </Container>
        </AppBar>
      )}

      {/* Modals */}
      <LoginModal />
      <RegisterModal />
      <InstallAppModal
        isInstallAppDialogOpen={isInstallAppDialogOpen}
        setIsInstallAppDialogOpen={setIsInstallAppDialogOpen}
      />
      <PricingModal />
    </>
  );
};

export default ApplicationBar;
