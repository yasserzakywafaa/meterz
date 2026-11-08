/**
 * Lengths in the review table: millimetres for metric drawings, feet and
 * inches for imperial ones. Values are always stored in mm.
 */

export type UnitSystem = "metric" | "imperial";

const MM_PER_IN = 25.4;

const fraction = (t: string): number => {
  // "1 1/2" -> 1.5, "3/4" -> 0.75, "8" -> 8
  return t
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      if (part.includes("/")) {
        const [a, b] = part.split("/").map(Number);
        return sum + (b ? a / b : NaN);
      }
      return sum + Number(part);
    }, 0);
};

/**
 * Parse what the QS typed into mm. Metric: plain numbers are mm ("200",
 * "0.2m", "20cm" also work). Imperial: "1'-6\"", "1' 6", "18\"", "1.5'",
 * "8 1/2\""; a bare number is inches.
 */
export const parseLength = (raw: string, system: UnitSystem): number | null => {
  const text = raw.trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/''/g, '"');
  if (!text) return null;
  let mm: number;
  const metric = text.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
  const feetInches = text.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*-?\s*(?:(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(?:"|in)?)?$/);
  const inches = text.match(/^(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(?:"|in|inch|inches)?$/);
  if (system === "metric" && metric) {
    const n = Number(metric[1]);
    mm = metric[2] === "m" ? n * 1000 : metric[2] === "cm" ? n * 10 : n;
  } else if (feetInches) {
    mm = (Number(feetInches[1]) * 12 + (feetInches[2] ? fraction(feetInches[2]) : 0)) * MM_PER_IN;
  } else if (/(mm|cm|m)$/.test(text) && metric) {
    const n = Number(metric[1]);
    mm = metric[2] === "m" ? n * 1000 : metric[2] === "cm" ? n * 10 : n;
  } else if (inches) {
    mm = fraction(inches[1]) * MM_PER_IN;
  } else {
    return null;
  }
  return Number.isFinite(mm) && mm > 0 ? Math.round(mm * 100) / 100 : null;
};

/** mm -> "200" (metric) or "1'-6\"" / "8\"" (imperial, to the nearest 1/4"). */
export const formatLength = (mm: number | null | undefined, system: UnitSystem): string => {
  if (mm == null || !Number.isFinite(mm)) return "";
  if (system === "metric") return String(Math.round(mm * 10) / 10);
  const totalIn = Math.round((mm / MM_PER_IN) * 4) / 4;
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn - ft * 12;
  const inText = Number.isInteger(inch) ? `${inch}` : `${Math.floor(inch)} ${Math.round((inch % 1) * 4)}/4`.replace(" 2/4", " 1/2").replace(/^0 /, "");
  return ft > 0 ? `${ft}'-${inText}"` : `${inText}"`;
};

export const AREA_UNIT: Record<UnitSystem, string> = { metric: "m²", imperial: "SF" };
export const VOLUME_UNIT: Record<UnitSystem, string> = { metric: "m³", imperial: "CY" };
export const LENGTH_UNIT: Record<UnitSystem, string> = { metric: "mm", imperial: "ft-in" };
export const toArea = (m2: number, system: UnitSystem) => (system === "imperial" ? m2 * 10.7639104 : m2);
export const toVolume = (m3: number, system: UnitSystem) => (system === "imperial" ? m3 * 1.307950619 : m3);
