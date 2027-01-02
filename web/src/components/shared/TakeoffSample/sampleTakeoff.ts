/**
 * The worked example on the home page and in "How it works": twelve pad footings on a 6 m × 5 m grid. Quantities follow
 * from the sizes below, so the drawing, the table and the total agree. Rates are examples.
 */
const FOOTINGS = 12;
const barKgPerM = (d: number) => (d * d) / 162.2;
const round = (n: number) => Math.round(n * 100) / 100;

/** T16 at 150 mm both ways in a 2.0 m footing with 50 mm cover. */
const barsEachWay = Math.ceil(1.9 / 0.15) + 1;

export type SampleElement = "footing" | "tie_beam" | "column";

const rows: { key: string; element: SampleElement; quantity: number; unit: string; rate: number }[] = [
  { key: "blinding", element: "footing", quantity: round(FOOTINGS * 2.2 * 2.2 * 0.1), unit: "m³", rate: 118 },
  { key: "footings", element: "footing", quantity: round(FOOTINGS * 2 * 2 * 0.6), unit: "m³", rate: 165 },
  // Clear between footings: 9 spans of 4 m and 8 spans of 3 m, 300 × 600.
  { key: "beams", element: "tie_beam", quantity: round((9 * 4 + 8 * 3) * 0.3 * 0.6), unit: "m³", rate: 190 },
  { key: "columns", element: "column", quantity: round(FOOTINGS * 0.4 * 0.4 * 3.2), unit: "m³", rate: 210 },
  {
    key: "rebar",
    element: "footing",
    quantity: round((FOOTINGS * 2 * barsEachWay * 1.9 * barKgPerM(16)) / 1000),
    unit: "t",
    rate: 1650,
  },
];

export const SAMPLE_ROWS = rows.map((row) => ({ ...row, amount: round(row.quantity * row.rate) }));
export const SAMPLE_TOTAL = round(SAMPLE_ROWS.reduce((sum, row) => sum + row.amount, 0));

/** Our quantities next to a client's BOQ for the same building (example figures). */
export const SAMPLE_COMPARISON: { key: string; element: SampleElement | "beam" | "slab"; ours: number; client: number }[] = [
  { key: "footings", element: "footing", ours: 96.7, client: 98.0 },
  { key: "columns", element: "column", ours: 42.6, client: 41.9 },
  { key: "beams", element: "beam", ours: 58.9, client: 71.5 },
  { key: "slabs", element: "slab", ours: 214.4, client: 210.0 },
];
