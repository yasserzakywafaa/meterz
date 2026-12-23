import { Frame, SceneDef, during, fillRect, loop, path, stroke, text } from "../draw";

/** Blog: every article is one more sheet in the set. It slides in, its lines are written, the next one follows. */
const SHEETS = 4;
const EACH = 3;
const CYCLE = SHEETS * EACH + 2;
const LINES = 6;

const geometry = (f: Frame) => {
  const t = loop(f.t, CYCLE);
  const h = f.h * 1.45;
  const w = Math.min(h * 1.25, f.w * 1.3);
  const step = Math.min(20, f.h * 0.13);
  const leave = during(t, CYCLE - 0.9, CYCLE);
  return {
    t, w, h, step, leave,
    sheet: (i: number) => {
      const come = during(t, i * EACH, i * EACH + 0.9);
      return {
        come,
        written: during(t, i * EACH + 0.8, (i + 1) * EACH - 0.3),
        x: f.cx - w / 2 + (i - (SHEETS - 1) / 2) * step + (1 - come) * f.w * 0.5,
        y: f.cy - h / 2 + (i - (SHEETS - 1) / 2) * step,
      };
    },
  };
};
const lineAt = (g: ReturnType<typeof geometry>, s: { x: number; y: number }, k: number) => ({
  x: s.x + g.w * 0.08,
  y: s.y + g.h * (0.3 + k * 0.1),
  length: g.w * (k === LINES - 1 ? 0.4 : 0.76 - ((k * 5) % 3) * 0.05),
});

export const register: SceneDef = {
  count: SHEETS,
  ease: 1,
  still: SHEETS * EACH + 0.6,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;
    const show = 1 - g.leave;
    for (let i = 0; i < SHEETS; i++) {
      const s = g.sheet(i);
      const a = s.come * show;
      if (a <= 0) continue;
      fillRect(f, "paper", a, s.x, s.y, g.w, g.h);
      ctx.beginPath();
      ctx.rect(s.x, s.y, g.w, g.h);
      stroke(f, "ink", 0.6 * a, 1.5);
      // Number in the title corner, heading, then the lines.
      ctx.beginPath();
      path(f, [[s.x + g.w * 0.82, s.y + g.h], [s.x + g.w * 0.82, s.y + g.h * 0.88], [s.x + g.w, s.y + g.h * 0.88]]);
      stroke(f, "ink", 0.35 * a);
      text(f, `0${i + 1}`, s.x + g.w * 0.91, s.y + g.h * 0.945, { align: "center", size: 10, alpha: 0.75 * a });
      fillRect(f, "accent", 0.9 * a, s.x + g.w * 0.08, s.y + g.h * 0.13, g.w * 0.46 * Math.min(1, s.written * 4), Math.max(5, g.h * 0.04));
      for (let k = 0; k < LINES; k++) {
        const l = lineAt(g, s, k);
        ctx.beginPath();
        path(f, [[l.x, l.y], [l.x + l.length, l.y]], Math.max(0, Math.min(1, s.written * (LINES + 1) - 1 - k)));
        stroke(f, "ink", 0.4 * a);
      }
    }
  },
  node: (i, f) => {
    // The pen: one square per sheet, at the end of the line being written.
    const g = geometry(f);
    const s = g.sheet(i);
    const p = s.written * (LINES + 1) - 1;
    const k = Math.min(LINES - 1, Math.max(0, Math.floor(p)));
    const l = lineAt(g, s, k);
    const writing = s.written > 0 && s.written < 1;
    return { x: l.x + l.length * Math.max(0, Math.min(1, p - k)), y: l.y, color: "accent", size: 5, a: writing ? 1 : 0 };
  },
};
