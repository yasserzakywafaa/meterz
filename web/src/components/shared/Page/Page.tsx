import "./Page.scss";

import { CSSProperties, useEffect } from "react";
import { Box, Container, ContainerTypeMap, Divider } from "@mui/material";
import { black, white } from "src/application/shared/themes";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import APP_CONSTANTS from "src/application/shared/app_constants";
import ApplicationBar from "../ApplicationBar/ApplicationBar";
import Footer from "../Footer/Footer";
import LoaderSpinner from "../Loader/LoaderSpinner";
import { Notification } from "../Notification/Notification";
import { OverridableComponent } from "@mui/material/OverridableComponent";
import ScrollToTopButton from "../ScrollToTopButton";
import classNames from "classnames";
import { routes } from "src/application/routes";
import { scrollToTop } from "@yasserzakywafaa/client-core/web";
import { PageSeoConfig, usePageSeo } from "@yasserzakywafaa/client-core/web/seo";
import { useAppResolvedThemeMode } from "src/application/hooks/useAppResolvedThemeMode";
import { useApplicationContext } from "src/application/store/Provider";
import { MainLandmark } from "./MainLandmark";
import { ErrorBoundary } from "src/components/shared/ErrorBoundary";
import { usePrerenderHead } from "./usePrerenderHead";

export interface PageProps {
  title: string;
  id?: string;
  className?: string;
  isLoading?: boolean;
  noIndex?: boolean;
  seo?: PageSeoConfig;
  style?: CSSProperties;
  children?: React.ReactNode;
  containerProps?: OverridableComponent<ContainerTypeMap<{}, "div">>;
  /** Extra head tags for the server-rendered HTML (after the page's own). */
  prerenderHead?: Array<[string, string]>;
}

/** Stable reference: usePageSeo lists it as an effect dependency. */
const getAppUrl = () => APP_CONSTANTS.APP_URL;

const Page = (params: PageProps) => {
  const {
    id,
    title,
    style,
    children,
    isLoading,
    noIndex = false,
    seo,
    className = "",
    containerProps = {},
  } = params;
  const {
    store: {
      state: { isFetching },
      setPreviousUrl,
    },
    manager: { handleFetchUserInfo, handleSetAuthInfo },
  } = useApplicationContext();
  const resolvedThemeMode = useAppResolvedThemeMode();

  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const authStatus = searchParams.get("authStatus");
  const provider = searchParams.get("provider");
  const userId = searchParams.get("userId");
  // const hasCallback = sessionStorage.getItem("oauthCallback");

  const isPageLoading = isLoading || isFetching;
  const pageClassNames = classNames({
    container: true,
    [className]: className,
  });

  const handleAuthSuccess = async () => {
    console.log("🔐 GoogleAuth: OAuth successful, executing callback");

    if (!userId) {
      throw new Error("User ID is required");
    }

    // Set authentication state immediately - cookies are already set by server
    localStorage.setItem(APP_CONSTANTS.LOCAL_STORAGE.AUTHENTICATED, "true");

    // Fetch user info using the authenticated endpoint (which uses cookies)
    try {
      const fetchedUser = await handleFetchUserInfo(userId);
      handleSetAuthInfo({
        isAuthenticated: true,
        user: fetchedUser,
      });
      navigate(routes.dashboard.base);
    } catch (error) {
      console.error("❌ Failed to fetch user info after OAuth:", error);
      // Still set authenticated state but with null user
      handleSetAuthInfo({
        isAuthenticated: true,
        user: null,
      });
    }

    // Clean up
    window.history.replaceState({}, "", window.location.pathname);
  };

  useEffect(() => {
    // Update page color
    const themeColorMetaTag = document.getElementById("theme-color");
    themeColorMetaTag &&
      themeColorMetaTag.setAttribute(
        "content",
        resolvedThemeMode === "dark" ? black : white,
      );
  }, [resolvedThemeMode]);

  useEffect(() => {
    if (!location.hash) scrollToTop();

    return () => {
      setPreviousUrl(location.pathname);
    };
  }, []);

  useEffect(() => {
    if (authStatus && provider && userId) {
      handleAuthSuccess();
    }
  }, [authStatus, provider, userId]);

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace("#", "");
      setTimeout(() => {
        const element = document.getElementById(id);
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 500);
    }
  }, [location.hash]);

  usePrerenderHead(params);

  usePageSeo({
    title,
    noIndex,
    seo,
    getAppUrl,
  });

  useEffect(() => {
    // Prevent scrolling while page is loading
    const htmlNode = document.getElementsByTagName("html")[0];
    if (isPageLoading) htmlNode.style.overflow = "hidden";
    else htmlNode.style.overflow = "";
  }, [isPageLoading]);

  return (
    <>
      <Box
        sx={(theme) => ({
          background: black,
          ...theme.applyStyles("light", { background: white }),
        })}
      />

      <Container
        // maxWidth={false}
        id={id}
        style={style}
        className={pageClassNames}
        {...containerProps}
      >
        <Notification />

        <ApplicationBar />

        <ScrollToTopButton />

        <MainLandmark>
          {/* A crash in the page's content keeps the header and footer. */}
          <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>
        </MainLandmark>

        {isPageLoading && <LoaderSpinner position="fixed" />}

        <Divider sx={{ my: 4 }} />
        <Footer />
      </Container>
    </>
  );
};

export default Page;
