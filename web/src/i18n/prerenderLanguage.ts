import i18n from "src/i18n/init";
import { languageForPath } from "src/i18n/languageForPath";

/** Before hydrating, switch to the language the page was prerendered in. */
export const setLanguageOfPrerenderedPage = (pathname: string): void => {
  void i18n.changeLanguage(languageForPath(pathname));
};
