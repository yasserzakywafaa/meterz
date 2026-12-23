import { SceneDef, dimension, during, lerp, loop, path, stroke, text } from "../draw";

/** Page not found: a plan with one wall missing. The survey walks the outline and stops at the gap. */
const CYCLE = 9;
const OUTLINE = [[0.35, -1], [-1, -1], [-1, 1], [1, 1], [1, -0.1]] as const;
const N = 14;

export const missing: SceneDef = {
  count: N,
  ease: 1,
  still: 8,
  draw: (f) => {
    const { ctx } = f;
    const w = Math.min(f.w * 0.8, f.h * 1.3);
    const h = f.h * 0.78;
    const pts = OUTLINE.map(([u, v]) => [f.cx + u * w, f.cy + v * h] as const);
    const t = loop(f.t, CYCLE);
    ctx.beginPath();
    path(f, pts);
    stroke(f, "ink", 0.4, 1.5);
    ctx.beginPath();
    path(f, pts, during(t, 0, 5));
    stroke(f, "accent", 0.9 * (1 - during(t, CYCLE - 0.8, CYCLE)), 1.5);
    // The gap: a dashed wall and a dimension nobody can read off.
    const found = during(t, 5, 5.8) * (1 - during(t, CYCLE - 0.8, CYCLE));
    ctx.beginPath();
    ctx.setLineDash([5, 5]);
    path(f, [pts[0], [f.cx + w, f.cy - h], pts[pts.length - 1]]);
    stroke(f, "error", 0.35 + 0.6 * found, 1.5);
    ctx.setLineDash([]);
    ctx.beginPath();
    dimension(f, f.cx - w, f.cy - h - 22, f.cx + w, f.cy - h - 22);
    stroke(f, "ink", 0.3);
    text(f, "404", f.cx + w * 0.42, f.cy - h * 0.42, { align: "center", size: Math.max(20, f.h * 0.24), weight: 600, color: "error", alpha: 0.3 + 0.65 * found });
  },
  node: (i, f) => {
    const w = Math.min(f.w * 0.8, f.h * 1.3);
    const h = f.h * 0.78;
    const pts = OUTLINE.map(([u, v]) => [f.cx + u * w, f.cy + v * h] as const);
    const lengths = pts.slice(1).map((p, k) => Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    let d = Math.max(0, during(loop(f.t, CYCLE), 0, 5) - i * 0.012) * total;
    for (let k = 0; k < lengths.length; k++) {
      if (d <= lengths[k] || k === lengths.length - 1) {
        const s = Math.min(1, d / lengths[k]);
        return { x: lerp(pts[k][0], pts[k + 1][0], s), y: lerp(pts[k][1], pts[k + 1][1], s), color: "accent", size: i ? 3 : 6, a: i ? 0.8 - i * 0.05 : 1 };
      }
      d -= lengths[k];
    }
    return { x: pts[0][0], y: pts[0][1] };
  },
};
