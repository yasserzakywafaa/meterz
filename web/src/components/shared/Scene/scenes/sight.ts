import { Frame, SceneDef, clamp01, dimension, fillRect, lerp, line, loop, path, smooth, stroke } from "../draw";

/**
 * Contact: a level sights across to a staff. Your question goes along the sight line, and the answer
 * comes back.
 */
const CYCLE = 9;
const N = 9;

const geometry = (f: Frame) => ({
  t: loop(f.t, CYCLE),
  ax: f.cx - f.w * 0.82,
  bx: f.cx + f.w * 0.82,
  y: f.cy - f.h * 0.34,
  ga: f.cy + f.h * 0.62,
  gb: f.cy + f.h * 0.3,
});

export const sight: SceneDef = {
  count: N * 2,
  ease: 1,
  still: 7,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;

    // Ground.
    ctx.beginPath();
    path(f, [
      [f.cx - f.w * 1.08, g.ga + 6], [g.ax, g.ga], [f.cx - f.w * 0.3, g.ga + 10],
      [f.cx + f.w * 0.2, g.gb + 26], [g.bx, g.gb], [f.cx + f.w * 1.08, g.gb - 4],
    ]);
    stroke(f, "ink", 0.5, 1.5);

    // The level on its tripod.
    ctx.beginPath();
    line(f, g.ax, g.y + 10, g.ax - f.h * 0.28, g.ga + 3);
    line(f, g.ax, g.y + 10, g.ax + f.h * 0.28, g.ga + 5);
    line(f, g.ax, g.y + 10, g.ax, g.ga);
    stroke(f, "ink", 0.5);
    fillRect(f, "paper", 1, g.ax - 15, g.y - 8, 30, 16);
    ctx.beginPath();
    ctx.rect(g.ax - 15, g.y - 8, 30, 16);
    ctx.rect(g.ax + 15, g.y - 4, 7, 8);
    line(f, g.ax - 7, g.y + 10, g.ax + 7, g.y + 10);
    stroke(f, "ink", 0.8, 1.5);

    // The staff, with its graduations.
    const top = f.cy - f.h * 0.95;
    fillRect(f, "paper", 1, g.bx - 6, top, 12, g.gb - top);
    ctx.beginPath();
    ctx.rect(g.bx - 6, top, 12, g.gb - top);
    stroke(f, "ink", 0.7, 1.5);
    const step = (g.gb - top) / 14;
    for (let i = 0; i < 14; i++) if (i % 2) fillRect(f, "ink", 0.6, i % 4 === 1 ? g.bx - 6 : g.bx, top + i * step, 6, step);

    // Sight line, and where it reads the staff.
    const sent = clamp01(g.t / 3);
    ctx.beginPath();
    ctx.setLineDash([6, 5]);
    path(f, [[g.ax + 22, g.y], [g.bx - 6, g.y]]);
    stroke(f, "ink", 0.25);
    ctx.setLineDash([]);
    ctx.beginPath();
    path(f, [[g.ax + 22, g.y], [g.bx - 6, g.y]], smooth(sent));
    stroke(f, "accent", g.t < CYCLE - 1 ? 0.85 : 0.85 * (CYCLE - g.t), 1.5);
    if (g.t > 3) {
      const a = 1 - smooth((g.t - CYCLE + 1) / 0.8);
      ctx.beginPath();
      line(f, g.bx - 14, g.y, g.bx + 14, g.y);
      stroke(f, "accent", a, 2);
    }

    ctx.beginPath();
    dimension(f, g.ax, f.cy + f.h * 0.92, g.bx, f.cy + f.h * 0.92);
    stroke(f, "ink", 0.3);
  },
  node: (i, f) => {
    const g = geometry(f);
    const back = i >= N;
    const k = i % N;
    const from = g.ax + 26;
    const to = g.bx - 12;
    // The question leaves at 0 s, the answer at 3.6 s: a short train of squares each way.
    const p = smooth((g.t - (back ? 3.6 : 0) - k * 0.14) / 2.2);
    const visible = p > 0 && p < 1;
    return {
      x: back ? lerp(to, from, p) : lerp(from, to, p),
      y: g.y + (back ? 9 : -9),
      color: back ? "accent" : "ink",
      size: k === 0 ? 5 : 3,
      a: visible ? 1 - k * 0.09 : 0,
    };
  },
};
