import { useTranslation } from "react-i18next";
import {
  ErrorBoundary as CoreErrorBoundary,
  ErrorFallback as CoreErrorFallback,
  type ErrorBoundaryProps,
  type ErrorFallbackProps,
  type ErrorFallbackText,
} from "@yasserzakywafaa/client-core/web/errors";

/** The error UI's text in the current language (common.json errorFallback.*). */
const useErrorText = (): ErrorFallbackText => {
  const { t } = useTranslation("common");
  return {
    kicker: t("errorFallback.kicker"),
    title: t("errorFallback.title"),
    body: t("errorFallback.body"),
    reload: t("errorFallback.reload"),
    home: t("errorFallback.home"),
    section: t("errorFallback.section"),
    retry: t("errorFallback.retry"),
  };
};

/** client-core's boundary, in the visitor's language. */
export const ErrorBoundary = (props: ErrorBoundaryProps) => (
  <CoreErrorBoundary text={useErrorText()} {...props} />
);

/** client-core's error page, in the visitor's language. */
export const ErrorFallback = (props: ErrorFallbackProps) => (
  <CoreErrorFallback text={useErrorText()} {...props} />
);
