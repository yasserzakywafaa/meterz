/**
 * Values rounded so that they add up to the rounded total shown with them (largest remainder): each
 * is its own value rounded down or up, never further away. Values that are not the parts of this total
 * are rounded as usual, so that a real difference stays visible.
 */
export const roundToTotal = (values: number[], total: number, digits = 2): number[] => {
  const unit = 10 ** digits;
  const cents = values.map((v) => Math.floor(v * unit + 1e-6));
  const left = Math.round(total * unit + 1e-6) - cents.reduce((a, c) => a + c, 0);
  if (left < 0 || left > values.length) return values.map((v) => Math.round(v * unit) / unit);
  const up = values
    .map((v, i) => ({ i, rest: v * unit - cents[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
    .slice(0, left);
  for (const { i } of up) cents[i] += 1;
  return cents.map((c) => c / unit);
};
