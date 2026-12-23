import { ColorKey, Frame, SceneDef, during, fillRect, line, loop, stroke, text } from "../draw";

/**
 * Compare with the client's BOQ: a check line runs down both bills. Rows that agree are joined; the
 * one that does not is pulled out with its difference.
 */
const ROWS: { kind: ColorKey; ours: number; client: number }[] = [
  { kind: "footing", ours: 0.62, client: 0.63 },
  { kind: "column", ours: 0.34, client: 0.335 },
  { kind: "beam", ours: 0.5, client: 0.607 },
  { kind: "slab", ours: 0.95, client: 0.93 },
];
const ODD = 2;
const CYCLE = 9;
const CHECK = 6;

const geometry = (f: Frame) => {
  const t = loop(f.t, CYCLE);
  const w = f.w * 0.78;
  const top = f.cy - f.h * 0.78;
  const row = (f.h * 1.56) / ROWS.length;
  return {
    t, w, top, row,
    ax: f.cx - f.w,
    bx: f.cx + f.w - w,
    y: (i: number) => top + (i + 0.5) * row,
    /** The check line, a little past the last row at the end. */
    line: top + during(t, 0.3, CHECK) * f.h * 1.56,
    out: 1 - during(t, CYCLE - 0.7, CYCLE),
  };
};

export const compare: SceneDef = {
  count: ROWS.length * 2,
  ease: 0.1,
  still: 7,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;
    const h = g.row * ROWS.length;
    for (const x of [g.ax, g.bx]) {
      fillRect(f, "paper", 1, x, g.top, g.w, h);
      ctx.beginPath();
      ctx.rect(x, g.top, g.w, h);
      for (let i = 1; i < ROWS.length; i++) line(f, x, g.top + i * g.row, x + g.w, g.top + i * g.row);
      stroke(f, "ink", 0.35);
    }
    ROWS.forEach((r, i) => {
      const y = g.y(i);
      const checked = g.line >= y ? g.out : 0;
      const full = g.w - 34;
      fillRect(f, r.kind, 0.25 + 0.7 * checked, g.ax + 22, y - 4, full * r.ours, 8);
      ctx.beginPath();
      ctx.rect(g.bx + 22, y - 4, full * r.client, 8);
      stroke(f, r.kind, 0.4 + 0.6 * checked, 1.5);
      if (!checked) return;
      ctx.beginPath();
      if (i === ODD) {
        ctx.setLineDash([4, 4]);
        line(f, g.ax + g.w, y, g.bx, y);
        stroke(f, "error", 0.95 * checked, 1.5);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.rect(g.bx + 22 + full * r.ours, y - 8, full * (r.client - r.ours), 16);
        stroke(f, "error", checked, 1.5);
        text(f, "+21.4%", g.bx + g.w - 6, y - g.row / 2 + 11, { align: "end", color: "error", weight: 600, alpha: checked, size: Math.min(11, g.row * 0.34) });
      } else {
        line(f, g.ax + g.w, y, g.bx, y);
        stroke(f, "ink", 0.5 * checked);
      }
    });
    if (g.t < CHECK) {
      ctx.beginPath();
      line(f, g.ax - 12, g.line, g.bx + g.w + 12, g.line);
      stroke(f, "accent", 0.85, 1.5);
    }
  },
  node: (i, f) => {
    const g = geometry(f);
    const row = i % ROWS.length;
    const side = i < ROWS.length ? 0 : 1;
    const y = g.y(row);
    const met = g.line >= y && g.t < CYCLE - 0.7 && row !== ODD;
    // Rows that agree meet in the middle.
    const mid = (g.ax + g.w + g.bx) / 2;
    if (met) return { x: mid + (side ? 3 : -3), y, color: ROWS[row].kind, size: 5 };
    return { x: (side ? g.bx : g.ax) + 12, y, color: ROWS[row].kind, size: 5 };
  },
};
