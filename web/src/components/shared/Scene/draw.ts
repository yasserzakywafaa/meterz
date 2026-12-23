/** What a scene needs to draw one frame, and the helpers every scene shares. */

export type ColorKey = "ink" | "accent" | "footing" | "column" | "beam" | "slab" | "error" | "paper";

export interface Frame {
  ctx: CanvasRenderingContext2D;
  /** Seconds played so far; stands still while paused. */
  t: number;
  /** Centre of the figure, and half the width and height it may fill. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  colors: Record<ColorKey, string>;
  /** Canvas font families: Plex Mono for figures and tags, the page font for words. */
  mono: string;
  sans: string;
  /** Right-to-left pages draw the figure mirrored; `text` turns the letters back. */
  rtl: boolean;
  /** Translated words the scene writes. */
  labels: string[];
}

/** Where a small square is heading. At opacity 0 it jumps there instead of gliding. */
export interface Target {
  x: number;
  y: number;
  color?: ColorKey;
  a?: number;
  size?: number;
}

export interface SceneDef {
  /** Number of squares. */
  count: number;
  /** How fast squares follow their targets (share of the way per frame at 60 fps; 1 = exactly on them). */
  ease?: number;
  /** The finished moment, in seconds: shown when the visitor prefers no motion. */
  still: number;
  draw: (f: Frame) => void;
  node: (i: number, f: Frame) => Target;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, s: number) => a + (b - a) * s;
/** One smooth step in and out: the only easing the scenes use. */
export const smooth = (v: number) => {
  const s = clamp01(v);
  return s * s * (3 - 2 * s);
};
/** 0 to 1 while `t` goes from `from` to `to`, eased. */
export const during = (t: number, from: number, to: number) => smooth((t - from) / (to - from));
export const loop = (t: number, seconds: number) => ((t % seconds) + seconds) % seconds;

export const stroke = (f: Frame, color: ColorKey, alpha: number, width = 1) => {
  f.ctx.strokeStyle = f.colors[color];
  f.ctx.globalAlpha = alpha;
  f.ctx.lineWidth = width;
  f.ctx.stroke();
};

type Pt = readonly [number, number];

/** Open or closed line through points, drawn only up to the share `upto` of its length. */
export const path = (f: Frame, pts: readonly Pt[], upto = 1) => {
  if (upto <= 0 || pts.length < 2) return;
  let left = upto * pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  f.ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const length = Math.hypot(bx - ax, by - ay);
    const s = length ? Math.min(1, left / length) : 1;
    f.ctx.lineTo(lerp(ax, bx, s), lerp(ay, by, s));
    left -= length;
  }
};

export const line = (f: Frame, x1: number, y1: number, x2: number, y2: number) => {
  f.ctx.moveTo(x1, y1);
  f.ctx.lineTo(x2, y2);
};

/** A dimension line with end ticks. */
export const dimension = (f: Frame, x1: number, y1: number, x2: number, y2: number, tick = 5) => {
  line(f, x1, y1, x2, y2);
  const vertical = x1 === x2;
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    if (vertical) line(f, x - tick, y, x + tick, y);
    else line(f, x, y - tick, x, y + tick);
  }
};

export const fillRect = (f: Frame, color: ColorKey, alpha: number, x: number, y: number, w: number, h: number) => {
  f.ctx.fillStyle = f.colors[color];
  f.ctx.globalAlpha = alpha;
  f.ctx.fillRect(x, y, w, h);
};

export const text = (
  f: Frame,
  value: string,
  x: number,
  y: number,
  { color = "ink", alpha = 0.7, size = 11, align = "start", font = "mono", weight = 400 }: {
    color?: ColorKey;
    alpha?: number;
    size?: number;
    align?: "start" | "center" | "end";
    font?: "mono" | "sans";
    weight?: 400 | 600;
  } = {},
) => {
  if (alpha <= 0.01) return;
  const { ctx } = f;
  ctx.save();
  ctx.translate(x, y);
  if (f.rtl) ctx.scale(-1, 1);
  ctx.font = `${weight} ${size}px ${f[font]}`;
  // "start" is the figure's own start side, which the mirroring puts on the right.
  ctx.textAlign = align === "center" ? "center" : (align === "start") !== f.rtl ? "left" : "right";
  // Tags and figures read left to right in every language.
  ctx.direction = f.rtl && font === "sans" ? "rtl" : "ltr";
  ctx.textBaseline = "middle";
  ctx.fillStyle = f.colors[color];
  ctx.globalAlpha = alpha;
  ctx.fillText(value, 0, 0);
  ctx.restore();
};
