import { ar } from "./ar";
import { de } from "./de";
import { en } from "./en";
import { fr } from "./fr";
import type { BrandText } from "./types";

/** Kept here rather than in the locale files, so only this page loads it. */
const TEXTS: Record<string, BrandText> = { en, de, fr, ar };

export const brandText = (language: string): BrandText => TEXTS[language.slice(0, 2)] ?? en;
