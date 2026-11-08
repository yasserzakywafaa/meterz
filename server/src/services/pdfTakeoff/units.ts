/**
 * Units for the PDF takeoff: drawing scales written in metric or imperial
 * form, US bar sizes, and metric -> imperial conversion of BOQ quantities.
 *
 * The AI reads scale text off the drawing; this code turns that text into a
 * ratio, so "1/8" = 1'-0"" always becomes 1:96 regardless of the model's maths.
 * Mirrors parse_scales() in server/python/pdf_takeoff/pdf_extractor.py.
 */

export interface ParsedScale {
  ratio: number;
  system: "metric" | "imperial";
  match: string;
}

const INCH = String.raw`(?:"|''|”|″|\s*in\.?|\s*inch(?:es)?)`;
const FOOT = String.raw`(?:'|’|′|\s*ft\.?|\s*feet|\s*foot)`;
const IMPERIAL_SCALE_RE = new RegExp(
  String.raw`(?<![\d/])(\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:\.\d+)?)\s*` +
    INCH +
    String.raw`\s*=\s*(\d+(?:\.\d+)?)\s*` +
    FOOT +
    String.raw`(?:\s*-?\s*(\d+(?:\s+\d+/\d+|/\d+)?)\s*` +
    INCH +
    ")?",
  "gi",
);
const METRIC_COLON_RE = /(?<![\d./])1\s*:\s*(\d{1,4})(?![\d.])/g;
const METRIC_SLASH_RE = /(?<![\d./])(?<!\d\s)1\s*\/\s*(\d{2,4})(?![\d."'”″/])/g;

/** "1 1/2" -> 1.5, "3/16" -> 0.1875, "2" -> 2 */
export const parseFraction = (text: string): number =>
  text
    .replace(/\s*\/\s*/g, "/")
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      if (part.includes("/")) {
        const [a, b] = part.split("/").map(Number);
        return sum + (b ? a / b : 0);
      }
      const n = Number(part);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);

/** All drawing scales in a piece of text, imperial first. */
export const parseScales = (raw: string | null | undefined): ParsedScale[] => {
  if (!raw) return [];
  const text = raw.replace(/⁄/g, "/");
  const found: ParsedScale[] = [];
  let stripped = text;
  for (const m of text.matchAll(IMPERIAL_SCALE_RE)) {
    const paperIn = parseFraction(m[1]);
    const realIn = Number(m[2]) * 12 + (m[3] ? parseFraction(m[3]) : 0);
    if (!(paperIn > 0 && realIn > 0)) continue;
    const ratio = realIn / paperIn;
    if (ratio >= 1 && ratio <= 20000) {
      found.push({ ratio: Math.round(ratio * 1000) / 1000, system: "imperial", match: m[0].trim() });
      stripped = stripped.replace(m[0], " ".repeat(m[0].length));
    }
  }
  for (const rx of [METRIC_COLON_RE, METRIC_SLASH_RE]) {
    for (const m of stripped.matchAll(rx)) {
      const ratio = Number(m[1]);
      if (ratio >= 1 && ratio <= 5000) found.push({ ratio, system: "metric", match: m[0].trim() });
    }
  }
  return found;
};

/** US (ASTM A615) bar size #n has a nominal diameter of n/8 inch. */
export const usBarDiameterMm = (size: string | number): number | null => {
  const n = typeof size === "number" ? size : Number(String(size).replace(/^#/, ""));
  return Number.isInteger(n) && n >= 3 && n <= 18 ? Math.round(n * 3.175 * 100) / 100 : null;
};

export const M3_TO_CY = 1.307950619;
export const M2_TO_SF = 10.7639104;
export const M_TO_LF = 3.280839895;
export const TONNE_TO_US_TON = 1.102311311;
