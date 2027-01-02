/** A share in whole percent, for reading: something is never shown as 0. The mark keeps "<1%" in this order in Arabic. */
export const percentOf = (part: number, whole: number): string => {
  const percent = whole ? (100 * part) / whole : 0;
  return percent > 0 && percent < 0.5 ? "\u200e<1" : String(Math.round(percent));
};
