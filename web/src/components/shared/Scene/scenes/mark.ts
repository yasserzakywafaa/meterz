import { Frame, SceneDef, dimension, during, loop, path, stroke, text } from "../draw";

/** Brand: the Meterz mark set out like a drawing: grid lines, twelve corner points, outlines, fill. */
const CYCLE = 12;
/** The mark's own coordinates (see Logo.tsx): a box of 1047 × 756. */
const BARS = [
  [[371, 162], [495, 432], [269, 918], [22, 918]],
  [[659, 162], [780, 432], [555, 918], [310, 918]],
  [[945, 162], [1069, 432], [844, 918], [598, 918]],
] as const;
const POINTS = BARS.flat();
const BOX = { x: 22, y: 162, w: 1047, h: 756 };

const geometry = (f: Frame) => {
  const s = Math.min((f.w * 1.7) / BOX.w, (f.h * 1.6) / BOX.h);
  const x0 = f.cx - (BOX.w * s) / 2;
  const y0 = f.cy - (BOX.h * s) / 2;
  // The mark never mirrors: undo the mirroring of right-to-left pages.
  const at = ([x, y]: readonly [number, number]) => {
    const px = x0 + (x - BOX.x) * s;
    return [f.rtl ? 2 * f.cx - px : px, y0 + (y - BOX.y) * s] as const;
  };
  return { t: loop(f.t, CYCLE), s, x0, y0, w: BOX.w * s, h: BOX.h * s, at };
};

export const mark: SceneDef = {
  count: POINTS.length,
  ease: 0.07,
  still: 9,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;
    const out = 1 - during(g.t, CYCLE - 1.2, CYCLE - 0.2);
    // Setting-out lines through the three levels of the mark.
    const guide = during(g.t, 0.4, 2);
    ctx.beginPath();
    for (const y of [162, 432, 918]) {
      const py = g.y0 + (y - BOX.y) * g.s;
      path(f, [[g.x0 - 26, py], [g.x0 + g.w + 26, py]], guide);
    }
    ctx.setLineDash([12, 3, 2, 3]);
    stroke(f, "ink", 0.35 * out);
    ctx.setLineDash([]);

    BARS.forEach((bar, i) => {
      const pts = bar.map(g.at);
      const drawn = during(g.t, 2.4 + i * 0.7, 4.4 + i * 0.7);
      const filled = during(g.t, 5.4 + i * 0.35, 6.6 + i * 0.35) * out;
      if (filled > 0) {
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = f.colors.accent;
        ctx.globalAlpha = filled;
        ctx.fill();
      }
      ctx.beginPath();
      path(f, [...pts, pts[0]], drawn);
      stroke(f, "accent", 0.95 * out, 1.5);
    });

    const dims = during(g.t, 6.4, 7.4) * out;
    ctx.beginPath();
    dimension(f, g.x0, g.y0 + g.h + 24, g.x0 + g.w, g.y0 + g.h + 24);
    dimension(f, g.x0 + g.w + 38, g.y0, g.x0 + g.w + 38, g.y0 + g.h);
    stroke(f, "ink", 0.4 * dims);
    text(f, "18", g.x0 + g.w / 2, g.y0 + g.h + 37, { align: "center", alpha: 0.75 * dims });
    text(f, "13", g.x0 + g.w + 48, g.y0 + g.h / 2, { alpha: 0.75 * dims });
  },
  node: (i, f) => {
    const g = geometry(f);
    if (g.t > 1 && g.t < CYCLE - 1) {
      const [x, y] = g.at(POINTS[i]);
      return { x, y, size: 5 };
    }
    // Loose on the sheet before and after.
    const a = i * 2.399 + g.t * 0.1;
    const r = 0.55 + ((i * 7) % 5) * 0.12;
    return { x: f.cx + Math.cos(a) * f.w * r, y: f.cy + Math.sin(a) * f.h * (r + 0.1), size: 4, a: 0.7 };
  },
};
