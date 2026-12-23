import { ColorKey, Frame, SceneDef, clamp01, dimension, fillRect, line, loop, path, smooth, stroke, text } from "../draw";

/**
 * Home: SwissLII's quoting scene, for a construction takeoff. A scan line crosses an L-shaped plan;
 * each element takes its colour as it is measured, its square moves into a line of the quantities,
 * and the total grows. The total is the sum of the lines shown.
 */
const CYCLE = 13;
const SCAN = 10;

const OUTLINE = [[-1, -1], [0.2, -1], [0.2, -0.2], [1, -0.2], [1, 1], [-1, 1], [-1, -1]] as const;
const WALLS = [
  [[-1, 0.1], [-0.3, 0.1], [-0.3, 1]],
  [[0.6, -0.2], [0.6, 1]],
] as const;

/** m³ each: column 0.4 × 0.4 × 3.2, beam 4.0 × 0.3 × 0.6, footing 2.0 × 2.0 × 0.6. */
const VOLUME = { column: 0.51, beam: 0.72, footing: 2.4 } as const;
type Kind = keyof typeof VOLUME;
const POINTS: { u: number; v: number; kind: Kind }[] = [
  { u: -1, v: -1, kind: "footing" },
  { u: -1, v: 0.1, kind: "column" },
  { u: -1, v: 1, kind: "footing" },
  { u: -0.4, v: -1, kind: "beam" },
  { u: -0.3, v: 0.1, kind: "column" },
  { u: -0.3, v: 1, kind: "beam" },
  { u: 0.2, v: -1, kind: "footing" },
  { u: 0.2, v: -0.2, kind: "column" },
  { u: 0.6, v: -0.2, kind: "beam" },
  { u: 0.6, v: 1, kind: "beam" },
  { u: 1, v: -0.2, kind: "column" },
  { u: 1, v: 1, kind: "footing" },
];
const TAGS = (() => {
  const seen = { column: 0, beam: 0, footing: 0 };
  return POINTS.map(({ kind }) => `${kind[0].toUpperCase()}${++seen[kind]}`);
})();

const geometry = (f: Frame) => {
  const r = Math.min(f.w / 1.18, f.h / 0.8);
  const px = f.cx - r * 0.5;
  const w = r * 0.68;
  const h = r * 0.62;
  const row = Math.max(13, r * 0.132);
  return {
    r, px, w, h, row,
    lx: f.cx + r * 0.52,
    lw: r * 0.66,
    top: f.cy - (row * (POINTS.length + 1)) / 2,
    scan: clamp01(loop(f.t, CYCLE) / SCAN),
    at: (u: number, v: number) => [px + u * w, f.cy + v * h] as const,
  };
};
/** The scan line runs a little past the plan on both sides, so the outer footings are covered too. */
const REACH = 1.15;
const measured = (scan: number, u: number) => (2 * scan - 1) * REACH > u;

export const takeoff: SceneDef = {
  count: POINTS.length,
  still: 11.5,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;
    const plan = (upTo: "all" | "measured") => {
      const color: ColorKey = upTo === "all" ? "ink" : "beam";
      ctx.beginPath();
      path(f, OUTLINE.map(([u, v]) => g.at(u, v)));
      stroke(f, color, upTo === "all" ? 0.42 : 0.95, 1.5);
      ctx.beginPath();
      WALLS.forEach((wall) => path(f, wall.map(([u, v]) => g.at(u, v))));
      stroke(f, color, upTo === "all" ? 0.24 : 0.7);
    };
    plan("all");

    // What the scan line has passed, in the elements' colours.
    const scanX = g.px + (2 * g.scan - 1) * REACH * g.w;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, scanX, f.cy * 2);
    ctx.clip();
    plan("measured");
    POINTS.forEach(({ u, v, kind }) => {
      const [x, y] = g.at(u, v);
      if (kind === "footing") {
        const s = g.r * 0.17;
        fillRect(f, "footing", 0.12, x - s / 2, y - s / 2, s, s);
        ctx.beginPath();
        ctx.rect(x - s / 2, y - s / 2, s, s);
        stroke(f, "footing", 0.9);
      }
      if (kind === "column") fillRect(f, "column", 0.9, x - 4, y - 4, 8, 8);
    });
    ctx.restore();

    ctx.beginPath();
    dimension(f, g.px - g.w, f.cy - g.h - 20, g.px + g.w, f.cy - g.h - 20);
    dimension(f, g.px - g.w - 20, f.cy - g.h, g.px - g.w - 20, f.cy + g.h);
    stroke(f, "ink", 0.3);

    // The scan line leaves once everything is measured.
    const gone = smooth((loop(f.t, CYCLE) - SCAN) / 0.6);
    ctx.beginPath();
    line(f, scanX, f.cy - g.h - 32, scanX, f.cy + g.h + 14);
    stroke(f, "accent", 0.8 * (1 - gone), 1.5);

    // The quantities.
    const done = POINTS.filter((p) => measured(g.scan, p.u));
    ctx.beginPath();
    POINTS.forEach((_, i) => line(f, g.lx + 10, g.top + i * g.row + g.row / 2, g.lx + g.lw, g.top + i * g.row + g.row / 2));
    stroke(f, "ink", 0.12);
    const size = Math.min(11, g.row * 0.72);
    POINTS.forEach((p, i) => {
      if (!measured(g.scan, p.u)) return;
      const y = g.top + i * g.row;
      text(f, TAGS[i], g.lx + 12, y, { size, alpha: 0.65 });
      text(f, VOLUME[p.kind].toFixed(2), g.lx + g.lw, y, { size, align: "end", alpha: 0.85 });
    });
    const ty = g.top + POINTS.length * g.row;
    ctx.beginPath();
    line(f, g.lx, ty - g.row / 2, g.lx + (g.lw * done.length) / POINTS.length, ty - g.row / 2);
    stroke(f, "accent", 0.9, 2);
    const total = done.reduce((sum, p) => sum + VOLUME[p.kind], 0);
    if (total) text(f, `${total.toFixed(2)} m³`, g.lx + g.lw, ty + 4, { size: size + 1, align: "end", weight: 600, alpha: 0.95 });
  },
  node: (i, f) => {
    const g = geometry(f);
    const p = POINTS[i];
    if (measured(g.scan, p.u)) return { x: g.lx, y: g.top + i * g.row, color: p.kind, size: 5 };
    const [x, y] = g.at(p.u, p.v);
    return { x, y };
  },
};
