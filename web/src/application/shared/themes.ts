import { Theme, ThemeOptions, createTheme } from "@mui/material/styles";
// Types theme.vars (CSS variables) as always present.
import type {} from "@mui/material/themeCssVarsAugmentation";
import type {} from "@mui/x-data-grid/themeAugmentation";

import { Languages } from "src/shared/languages";

/**
 * The look: a drawing sheet. Cool film-grey paper, ink text, thin rules, one drafting blue for
 * actions, and a colour per element type (footings, columns, beams, slabs) that follows a quantity
 * from the drawing to its BOQ row. Colours are CSS variables, so they follow the light/dark scheme.
 */
export const primaryColor = "var(--mui-palette-primary-main)";
/** The primary colour at an opacity, e.g. for a tint behind a selected row. */
export const primaryAlpha = (opacity: number) =>
  `rgba(var(--mui-palette-primary-mainChannel) / ${opacity})`;

/** The element colours per scheme, as values: the CSS variables below are made from these. */
export const elementPalette = {
  light: { footing: "#B4472A", tie_beam: "#946200", column: "#0B766A", wall: "#7A4A9E", beam: "#2F66C4", slab: "#5C6B77", stair: "#A23B72" },
  dark: { footing: "#F08F70", tie_beam: "#E0B04A", column: "#4FC3B2", wall: "#C7A2E3", beam: "#86AEF2", slab: "#A2B1BE", stair: "#EE93C0" },
} as const;
const elementVars = (colors: Record<string, string>) =>
  Object.fromEntries(Object.entries(colors).map(([name, value]) => [`--el-${name}`, value]));

/** One colour per element type, on drawings and in the tables that come from them. */
export const elementColors = {
  footing: "var(--el-footing)",
  tie_beam: "var(--el-tie_beam)",
  column: "var(--el-column)",
  wall: "var(--el-wall)",
  beam: "var(--el-beam)",
  slab: "var(--el-slab)",
  stair: "var(--el-stair)",
} as const;

export const pageColors = { light: "#F4F6F8", dark: "#0E1620" } as const;

/** Square corners everywhere, as on a drawing sheet. */
export const borderRadius = "0px";
/** Tags, dimensions and figures on drawings and scenes; words stay in the page font. */
export const fontMono = `"Plex Mono", ui-monospace, monospace`;
const easeOut = "cubic-bezier(0.23, 1, 0.32, 1)";

export const dataGridStyle = (theme: Theme): object => ({
  border: `1px solid ${theme.vars.palette.divider}`,
  borderRadius,
  backgroundColor: theme.vars.palette.background.paper,
  "--DataGrid-t-color-border-base": theme.vars.palette.divider,
  "--DataGrid-t-header-background-base": theme.vars.palette.background.default,
  "& .MuiDataGrid-columnHeaderTitle": { fontWeight: 600, fontSize: "0.8125rem" },
  "& .MuiDataGrid-row:hover": { backgroundColor: primaryAlpha(0.05) },
  "& .MuiDataGrid-cell": { fontVariantNumeric: "tabular-nums" },
  "& .MuiDataGrid-toolbar .MuiIconButton-root": { color: theme.vars.palette.text.secondary },
});

const fontFamily = [
  ...Languages.flatMap((language) => language.fontFamily ?? []),
  "system-ui",
  "sans-serif",
].join(", ");

/** Text in the colour on a light tint of it: chips and alerts. */
const tint = (color: string) => ({
  color: `var(--mui-palette-${color}-main)`,
  backgroundColor: `rgba(var(--mui-palette-${color}-mainChannel) / 0.1)`,
});

/** Typography and component styles shared by the light and dark schemes. */
const themeOptions = (rtl: boolean): ThemeOptions => {
  // Arabic letters join: never track them.
  const heading = (tracking: string) => ({
    fontWeight: 600,
    letterSpacing: rtl ? 0 : tracking,
    textWrap: "balance" as const,
  });
  return {
    shape: { borderRadius: 0 },
    typography: {
      fontFamily,
      h1: { ...heading("-0.03em"), fontSize: "clamp(2.25rem, 1.4rem + 3.4vw, 4rem)", lineHeight: rtl ? 1.3 : 1.04 },
      h2: { ...heading("-0.025em"), fontSize: "clamp(1.75rem, 1.35rem + 1.7vw, 2.625rem)", lineHeight: rtl ? 1.35 : 1.1 },
      h3: { ...heading("-0.02em"), fontSize: "clamp(1.375rem, 1.2rem + 0.7vw, 1.75rem)", lineHeight: 1.2 },
      h4: { ...heading("-0.015em"), fontSize: "1.5rem", lineHeight: 1.25 },
      h5: { ...heading("-0.01em"), fontSize: "1.25rem", lineHeight: 1.3 },
      h6: { ...heading("-0.005em"), fontSize: "1.0625rem", lineHeight: 1.35 },
      subtitle1: { fontWeight: 500, lineHeight: 1.45 },
      subtitle2: { fontWeight: 600, lineHeight: 1.45 },
      body1: { fontSize: "1rem", lineHeight: 1.6 },
      body2: { fontSize: "0.875rem", lineHeight: 1.5 },
      caption: { fontSize: "0.8125rem", lineHeight: 1.45 },
      button: { fontWeight: 600, textTransform: "none", letterSpacing: 0 },
      overline: { fontSize: "0.8125rem", fontWeight: 600, textTransform: "none", letterSpacing: 0, lineHeight: 1.5 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: (theme) => ({
          ":root": elementVars(elementPalette.light),
          ".dark": elementVars(elementPalette.dark),
          body: { backgroundColor: theme.vars.palette.background.default },
        }),
      },
      MuiTypography: {
        defaultProps: {
          // subtitle1/2 are styled text, not headings (MUI maps them to <h6> by default).
          variantMapping: { subtitle1: "p", subtitle2: "p" },
        },
      },
      MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: "none" } } },
      MuiListItemIcon: { styleOverrides: { root: { minWidth: 36 } } },
      MuiCard: {
        defaultProps: { variant: "outlined" },
        styleOverrides: { root: { borderRadius } },
      },
      MuiAccordion: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: "transparent",
            "&.MuiPaper-root": { borderRadius },
          },
        },
      },
      MuiButtonBase: {
        styleOverrides: {
          root: {
            "&.Mui-focusVisible": {
              outline: `2px solid ${primaryColor}`,
              outlineOffset: 2,
            },
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius,
            whiteSpace: "nowrap",
            transition: `background-color 160ms ${easeOut}, border-color 160ms ${easeOut}, color 160ms ${easeOut}, transform 160ms ${easeOut}`,
            "&:active": { transform: "scale(0.98)" },
            // MUI spaces these with physical margins; Arabic needs them mirrored.
            '[dir="rtl"] & .MuiButton-startIcon': { marginRight: -4, marginLeft: 8 },
            '[dir="rtl"] & .MuiButton-endIcon': { marginRight: 8, marginLeft: -4 },
          },
          sizeLarge: { padding: "11px 20px", fontSize: "1rem" },
          outlined: ({ theme, ownerState }) => ({
            ...((!ownerState.color || ownerState.color === "primary") && {
              color: theme.vars.palette.text.primary,
              borderColor: theme.vars.palette.borderStrong,
              backgroundColor: theme.vars.palette.background.paper,
              "& .MuiButton-startIcon, & .MuiButton-endIcon": { color: theme.vars.palette.text.secondary },
              "&:hover": {
                borderColor: theme.vars.palette.text.secondary,
                backgroundColor: theme.vars.palette.background.default,
              },
            }),
          }),
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius,
            transition: `background-color 160ms ${easeOut}, transform 160ms ${easeOut}`,
            "&:active": { transform: "scale(0.96)" },
          },
        },
      },
      MuiToggleButton: { styleOverrides: { root: { textTransform: "none" } } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderRadius,
            backgroundColor: theme.vars.palette.background.paper,
            "& .MuiOutlinedInput-notchedOutline": { borderColor: theme.vars.palette.borderStrong },
          }),
          input: { "&[type=number]": { fontVariantNumeric: "tabular-nums" } },
        },
      },
      MuiFormHelperText: { styleOverrides: { root: { marginInlineStart: 0, textAlign: "start" } } },
      MuiTabs: { styleOverrides: { indicator: { height: 2 } } },
      MuiTab: {
        styleOverrides: {
          root: ({ theme }) => ({
            textTransform: "none",
            fontWeight: 600,
            minHeight: 44,
            "&.Mui-selected": { color: theme.vars.palette.text.primary },
          }),
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderBottomColor: theme.vars.palette.divider,
            fontVariantNumeric: "tabular-nums",
          }),
          head: ({ theme }) => ({
            fontWeight: 600,
            fontSize: "0.8125rem",
            lineHeight: 1.4,
            color: theme.vars.palette.text.secondary,
            backgroundColor: theme.vars.palette.background.default,
            borderBottom: `1px solid ${theme.vars.palette.borderStrong}`,
          }),
        },
      },
      MuiTableContainer: { styleOverrides: { root: { scrollbarWidth: "thin" } } },
      MuiTooltip: {
        styleOverrides: {
          tooltip: ({ theme }) => ({
            fontSize: "0.8125rem",
            fontWeight: 400,
            color: theme.vars.palette.background.paper,
            backgroundColor: theme.vars.palette.text.primary,
          }),
        },
      },
      MuiAvatar: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderRadius,
            fontSize: "0.8125rem",
            fontWeight: 600,
            color: theme.vars.palette.text.primary,
            backgroundColor: primaryAlpha(0.14),
          }),
        },
      },
      MuiLink: {
        defaultProps: { underline: "hover" },
        styleOverrides: { root: { textUnderlineOffset: "0.18em" } },
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius } },
      },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.25rem", fontWeight: 600 } } },
      MuiDialogActions: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: "12px 24px",
            borderTop: `1px solid ${theme.vars.palette.divider}`,
          }),
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: ({ theme }) => ({
            border: `1px solid ${theme.vars.palette.divider}`,
            boxShadow: "0 8px 24px -8px rgba(9, 20, 32, 0.28)",
          }),
        },
      },
      MuiMenuItem: { styleOverrides: { root: { fontSize: "0.9375rem" } } },
      MuiAlert: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderRadius,
            alignItems: "flex-start",
            color: theme.vars.palette.text.primary,
            // MUI puts this gap on the physical right; Arabic needs it on the other side.
            "& .MuiAlert-icon": { marginRight: 0, marginInlineEnd: 12 },
          }),
          standard: ({ ownerState }) => {
            const color = ownerState.severity ?? "success";
            return {
              backgroundColor: `rgba(var(--mui-palette-${color}-mainChannel) / 0.08)`,
              border: `1px solid rgba(var(--mui-palette-${color}-mainChannel) / 0.3)`,
              "& .MuiAlert-icon": { color: `var(--mui-palette-${color}-main)` },
            };
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius, fontWeight: 600 },
          filled: ({ ownerState }) =>
            ownerState.color && ownerState.color !== "default" ? tint(ownerState.color) : {},
          outlined: ({ theme }) => ({ borderColor: theme.vars.palette.borderStrong }),
        },
      },
      // without an RTL plugin these two stay on the left side in Arabic
      MuiStepConnector: {
        styleOverrides: { alternativeLabel: { "[dir=rtl] &": { left: "calc(50% + 20px)", right: "calc(-50% + 20px)" } } },
      },
      MuiStepLabel: {
        styleOverrides: { iconContainer: { "[dir=rtl] &:not(.MuiStepLabel-alternativeLabel)": { paddingRight: 0, paddingLeft: 8 } } },
      },
      MuiStepIcon: {
        styleOverrides: { text: { fontWeight: 600 } },
      },
      MuiLinearProgress: { styleOverrides: { root: { borderRadius, height: 4 } } },
    },
  };
};

declare module "@mui/material/styles" {
  interface Palette {
    /** Edges of inputs, buttons and table heads: darker than `divider`. */
    borderStrong: string;
  }
  interface PaletteOptions {
    borderStrong?: string;
  }
}

export const lightPalette = {
  primary: { main: "#1B4B9B", light: "#4F7CC9", dark: "#13376F", contrastText: "#FFFFFF" },
  secondary: { main: "#4F5F6B", contrastText: "#FFFFFF" },
  background: { default: pageColors.light, paper: "#FFFFFF" },
  text: { primary: "#15212B", secondary: "#4F5F6B" },
  success: { main: "#1B7446" },
  warning: { main: "#96510A" },
  error: { main: "#B42318" },
  info: { main: "#1B5E87" },
  divider: "#DCE2E7",
  borderStrong: "#B3BFC9",
};

export const darkPalette = {
  primary: { main: "#86AEF2", light: "#AFC9F7", dark: "#5F8EDC", contrastText: "#0B1626" },
  secondary: { main: "#A2B1BE", contrastText: "#0B1626" },
  background: { default: pageColors.dark, paper: "#15202C" },
  text: { primary: "#E7EDF2", secondary: "#A2B1BE" },
  success: { main: "#6CC494" },
  warning: { main: "#E5A654" },
  error: { main: "#F28B7E" },
  info: { main: "#7DBBE0" },
  divider: "#273542",
  borderStrong: "#435566",
};

/**
 * One theme for both schemes, written as CSS variables: the server renders
 * the same HTML for everyone and the `light`/`dark` class on <html> (set
 * before the first paint by InitColorSchemeScript) picks the colours.
 * In sx, branch on the scheme with theme.applyStyles and read scheme
 * colours from theme.vars, never from theme.palette.mode.
 */
export const createAppTheme = (direction: "ltr" | "rtl" = "ltr") =>
  createTheme({
    ...themeOptions(direction === "rtl"),
    direction,
    cssVariables: { colorSchemeSelector: "class" },
    defaultColorScheme: "dark",
    colorSchemes: {
      light: { palette: lightPalette },
      dark: { palette: darkPalette },
    },
  });
