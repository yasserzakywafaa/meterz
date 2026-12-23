import { SceneDef, clamp01, dimension, fillRect, line, loop, stroke, text } from "../draw";

/**
 * Pricing: the plans as buildings in elevation, each with more floors for more projects. A level
 * line rises and every floor it passes is filled. Labels: the plan names.
 */
const FLOORS = [1, 3, 5, 7, 10];
const TOP = Math.max(...FLOORS);
const TOTAL = FLOORS.reduce((a, b) => a + b, 0);
const CYCLE = 12;
const RISE = 8.5;
const PLACES = FLOORS.flatMap((floors, tower) => Array.from({ length: floors }, (_, floor) => ({ tower, floor })));

export const levels: SceneDef = {
  count: TOTAL,
  ease: 0.1,
  still: 10,
  draw: (f) => {
    const { ctx } = f;
    const bay = (2 * f.w) / FLOORS.length;
    const ground = f.cy + f.h * 0.72;
    const storey = (f.h * 1.66) / TOP;
    const level = clamp01(loop(f.t, CYCLE) / RISE) * TOP;

    ctx.beginPath();
    line(f, f.cx - f.w - 12, ground, f.cx + f.w + 12, ground);
    stroke(f, "ink", 0.6, 1.5);
    FLOORS.forEach((floors, i) => {
      const x = f.cx - f.w + bay * i + bay * 0.18;
      const w = bay * 0.64;
      const built = Math.min(floors, level);
      ctx.beginPath();
      ctx.rect(x, ground - floors * storey, w, floors * storey);
      for (let k = 1; k < floors; k++) line(f, x, ground - k * storey, x + w, ground - k * storey);
      stroke(f, "ink", 0.22);
      ctx.beginPath();
      line(f, x, ground, x, ground - built * storey);
      line(f, x + w, ground, x + w, ground - built * storey);
      stroke(f, "column", 0.9, 1.5);
      ctx.beginPath();
      for (let k = 1; k <= Math.floor(built + 0.001); k++) line(f, x, ground - k * storey, x + w, ground - k * storey);
      stroke(f, "slab", 0.9, 1.5);
      if (f.labels[i]) text(f, f.labels[i], x + w / 2, ground + 16, { align: "center", font: "sans", size: 12, alpha: level >= floors ? 0.9 : 0.5 });
    });

    // The level line and the height it has reached.
    const y = ground - level * storey;
    ctx.beginPath();
    line(f, f.cx - f.w - 12, y, f.cx + f.w + 12, y);
    stroke(f, "accent", 0.75, 1.5);
    ctx.beginPath();
    dimension(f, f.cx - f.w - 24, ground, f.cx - f.w - 24, ground - TOP * storey);
    stroke(f, "ink", 0.3);
    fillRect(f, "accent", 1, f.cx - f.w - 27, y - 3, 6, 6);
  },
  node: (i, f) => {
    const { tower, floor } = PLACES[i];
    const bay = (2 * f.w) / FLOORS.length;
    const ground = f.cy + f.h * 0.72;
    const storey = (f.h * 1.66) / TOP;
    const level = clamp01(loop(f.t, CYCLE) / RISE) * TOP;
    const x = f.cx - f.w + bay * (tower + 0.5);
    if (level >= floor + 0.6) return { x, y: ground - (floor + 0.5) * storey, color: "accent", size: 5 };
    // Waiting on the ground line, in front of its building.
    return { x: x + (((floor * 5) % 9) - 4) * bay * 0.06, y: ground - 3, size: 3, a: 0.5 };
  },
};
