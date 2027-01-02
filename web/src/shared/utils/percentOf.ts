/** A share in whole percent, for reading: something is never shown as 0. */
export const percentOf = (part: number, whole: number): string => {
  const percent = whole ? (100 * part) / whole : 0;
  return percent > 0 && percent < 0.5 ? "<1" : String(Math.round(percent));
};
