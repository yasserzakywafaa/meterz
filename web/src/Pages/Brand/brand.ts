import { darkPalette, elementPalette, lightPalette } from "src/application/shared/themes";

/** What the brand page and /brand.md share, in every language: values come from the theme. */

export const BRAND_VERSION = "1.0";
export const LOGO_PACK = "/brand/Meterz_Logo-Pack.zip";
export const BRAND_TEXT_VERSION = "/brand.md";

/** The mark (Logo.tsx): 1047 × 756 units, three bars of four corners. */
export const MARK_PATH = "M371 162l124 270-226 486H22zM659 162l121 270-225 486H310zM945 162l124 270-225 486H598z";
export const MARK_BOX = { x: 22, y: 162, w: 1047, h: 756 };

export type Ground = "light" | "dark" | "blue" | "white";
export const grounds: Record<Ground, string> = {
  light: lightPalette.background.default,
  dark: darkPalette.background.default,
  blue: lightPalette.primary.main,
  white: "#FFFFFF",
};

export type LogoFileKey = "wide" | "wideDark" | "wideInk" | "wideWhite" | "mark" | "markDark" | "avatarBlue" | "avatarLight" | "avatarDark";
export const logoFiles: { key: LogoFileKey; ground: Ground; src: string; png?: string }[] = [
  { key: "wide", ground: "light", src: "/brand/meterz_logo_light.svg", png: "/brand/meterz_logo_light.png" },
  { key: "wideDark", ground: "dark", src: "/brand/meterz_logo_dark.svg", png: "/brand/meterz_logo_dark.png" },
  { key: "wideInk", ground: "white", src: "/brand/meterz_logo_ink.svg" },
  { key: "wideWhite", ground: "blue", src: "/brand/meterz_logo_white.svg" },
  { key: "mark", ground: "light", src: "/brand/meterz_mark_light.svg" },
  { key: "markDark", ground: "dark", src: "/brand/meterz_mark_dark.svg" },
  { key: "avatarBlue", ground: "light", src: "/brand/meterz_avatar_blue_1024.png" },
  { key: "avatarLight", ground: "white", src: "/brand/meterz_avatar_light_1024.png" },
  { key: "avatarDark", ground: "light", src: "/brand/meterz_avatar_dark_1024.png" },
];

export type RoleKey = "primary" | "page" | "sheet" | "ink" | "secondary" | "rule" | "edge";
export const colorRoles: { key: RoleKey; light: string; dark: string }[] = [
  { key: "primary", light: lightPalette.primary.main, dark: darkPalette.primary.main },
  { key: "page", light: lightPalette.background.default, dark: darkPalette.background.default },
  { key: "sheet", light: lightPalette.background.paper, dark: darkPalette.background.paper },
  { key: "ink", light: lightPalette.text.primary, dark: darkPalette.text.primary },
  { key: "secondary", light: lightPalette.text.secondary, dark: darkPalette.text.secondary },
  { key: "rule", light: lightPalette.divider, dark: darkPalette.divider },
  { key: "edge", light: lightPalette.borderStrong, dark: darkPalette.borderStrong },
];

export type ElementKey = keyof typeof elementPalette.light;
export const elementRoles = (Object.keys(elementPalette.light) as ElementKey[]).map((key) => ({
  key,
  light: elementPalette.light[key],
  dark: elementPalette.dark[key],
}));

export type StatusKey = "success" | "warning" | "error";
export const statusRoles = (["success", "warning", "error"] as StatusKey[]).map((key) => ({
  key,
  light: lightPalette[key].main,
  dark: darkPalette[key].main,
}));

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast ratio, rounded down to one decimal so that it never flatters. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.floor(((hi + 0.05) / (lo + 0.05)) * 10) / 10;
};
export const contrastLevel = (ratio: number) => (ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : "–");

/** Pairs in use: the text role on the ground role. */
export const contrastPairs: { text: RoleKey | ElementKey | "white"; ground: RoleKey }[] = [
  { text: "ink", ground: "page" },
  { text: "secondary", ground: "page" },
  { text: "primary", ground: "page" },
  { text: "white", ground: "primary" },
  { text: "footing", ground: "sheet" },
  { text: "column", ground: "sheet" },
  { text: "beam", ground: "sheet" },
  { text: "slab", ground: "sheet" },
];
export const pairRatio = ({ text, ground }: (typeof contrastPairs)[number], scheme: "light" | "dark") => {
  const all = [...colorRoles, ...elementRoles];
  const value = (key: string) => all.find((role) => role.key === key)?.[scheme] ?? "#FFFFFF";
  const front = text === "white" ? (scheme === "light" ? lightPalette : darkPalette).primary.contrastText : value(text);
  return contrast(front, value(ground));
};

export type TypeKey = "h1" | "h2" | "h3" | "body" | "small" | "figure";
export const typeScale: { key: TypeKey; variant?: "h1" | "h2" | "h3" | "body1" | "body2"; font: string; weight: string; size: string; line: string; lineArabic?: string }[] = [
  { key: "h1", variant: "h1", font: "Archivo", weight: "600", size: "64 / 36 px", line: "1.04", lineArabic: "1.3" },
  { key: "h2", variant: "h2", font: "Archivo", weight: "600", size: "42 / 28 px", line: "1.1", lineArabic: "1.35" },
  { key: "h3", variant: "h3", font: "Archivo", weight: "600", size: "28 / 22 px", line: "1.2" },
  { key: "body", variant: "body1", font: "Archivo", weight: "400", size: "16 px", line: "1.6" },
  { key: "small", variant: "body2", font: "Archivo", weight: "400", size: "14 px", line: "1.5" },
  { key: "figure", font: "IBM Plex Mono", weight: "400 / 600", size: "11–15 px", line: "1.4" },
];
