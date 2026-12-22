import { LocaleRedirect } from "@yasserzakywafaa/client-core/web/i18n";

/** "/" sends visitors to their stored or detected locale, as before. */
export default function LocaleRedirectRoute() {
  return <LocaleRedirect />;
}
