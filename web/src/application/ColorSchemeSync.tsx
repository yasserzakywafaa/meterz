import type { ThemePreference } from "@yasserzakywafaa/client-core";
import { useColorScheme } from "@mui/material/styles";
import { useEffect } from "react";

/**
 * Hands the app's theme preference (settings panel, signed-in user) to MUI,
 * which switches the `light`/`dark` class on <html> and saves the choice
 * where InitColorSchemeScript reads it before the next first paint.
 */
export const ColorSchemeSync = ({ preference }: { preference: ThemePreference }) => {
  const { setMode } = useColorScheme();
  useEffect(() => setMode(preference), [preference, setMode]);
  return null;
};
