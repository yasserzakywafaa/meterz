import { useColorScheme } from "@mui/material/styles";
import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

/**
 * The scheme in use ("light" | "dark") for code that must branch in JS (a
 * third-party widget's own theme prop). Styles should use theme.applyStyles
 * instead: this is dark until hydration, like the server-rendered HTML.
 */
export const useAppResolvedThemeMode = (): "light" | "dark" => {
  const { colorScheme } = useColorScheme();
  return useHydrated() && colorScheme ? colorScheme : "dark";
};
