import { ColorKey, Frame, SceneDef, during, fillRect, line, loop, path, stroke, text } from "../draw";

/**
 * How it works: one sheet moves through five stations and gains a layer at each: set up, measured,
 * described, priced, exported. Labels: the five station names.
 */
const STATIONS = 5;
const STEP = 2.3;
const CYCLE = STATIONS * STEP + 2.5;
const MOVE = 0.8;
const ROWS = 5;
const KINDS: ColorKey[] = ["footing", "footing", "beam", "column", "slab"];

const geometry = (f: Frame) => {
  const t = loop(f.t, CYCLE);
  const h = f.h * 1.35;
  const w = h * 0.74;
  const left = f.cx - f.w + w / 2;
  const span = 2 * f.w - w;
  // Glides to the next station, then stands while it gains its layer.
  let at = 0;
  for (let i = 1; i < STATIONS; i++) at += during(t, i * STEP, i * STEP + MOVE);
  const x = left + (span * at) / (STATIONS - 1);
  return {
    t, w, h, x, left, span,
    x0: x - w / 2,
    y0: f.cy - f.h * 0.98,
    /** Share of station i's layer that is drawn. */
    layer: (i: number) => during(t, i * STEP + (i ? MOVE : 0), (i + 1) * STEP - 0.2),
    station: Math.min(STATIONS - 1, Math.floor(t / STEP)),
    rail: f.cy + f.h * 0.62,
    rowY: (i: number) => f.cy - f.h * 0.98 + h * (0.44 + i * 0.09),
  };
};

export const workflow: SceneDef = {
  count: ROWS * 3,
  ease: 0.1,
  still: STATIONS * STEP + 1,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;

    // The rail with its stations.
    ctx.beginPath();
    line(f, g.left, g.rail, g.left + g.span, g.rail);
    stroke(f, "ink", 0.3);
    ctx.beginPath();
    line(f, g.left, g.rail, g.x, g.rail);
    stroke(f, "accent", 0.9, 1.5);
    for (let i = 0; i < STATIONS; i++) {
      const x = g.left + (g.span * i) / (STATIONS - 1);
      const passed = i <= g.station;
      fillRect(f, "paper", 1, x - 4, g.rail - 4, 8, 8);
      ctx.beginPath();
      ctx.rect(x - 4, g.rail - 4, 8, 8);
      stroke(f, passed ? "accent" : "ink", passed ? 1 : 0.4);
      if (passed) fillRect(f, "accent", 0.9, x - 2, g.rail - 2, 4, 4);
    }
    const label = f.labels[g.station];
    if (label) {
      // Kept inside the figure at the first and last station.
      const x = g.left + (g.span * g.station) / (STATIONS - 1);
      const align = g.station === 0 ? "start" : g.station === STATIONS - 1 ? "end" : "center";
      const edge = align === "start" ? g.left - 4 : align === "end" ? g.left + g.span + 4 : x;
      text(f, label, edge, g.rail + 24, { align, font: "sans", size: 13, weight: 600, alpha: 0.95 });
    }

    // The sheet.
    const { x0, y0, w, h } = g;
    fillRect(f, "paper", 1, x0, y0, w, h);
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    stroke(f, "ink", 0.6, 1.5);

    // 1 Set up: title block. 2 Measured: a small plan (its squares become the rows).
    const pad = w * 0.1;
    ctx.beginPath();
    path(f, [[x0, y0 + h * 0.92], [x0 + w, y0 + h * 0.92]], g.layer(0));
    path(f, [[x0 + w * 0.66, y0 + h * 0.92], [x0 + w * 0.66, y0 + h]], g.layer(0));
    stroke(f, "ink", 0.4);
    const px = x0 + pad;
    const py = y0 + h * 0.09;
    const pw = w - pad * 2;
    const ph = h * 0.24;
    ctx.beginPath();
    path(f, [[px, py], [px + pw * 0.6, py], [px + pw * 0.6, py + ph * 0.4], [px + pw, py + ph * 0.4], [px + pw, py + ph], [px, py + ph], [px, py]], g.layer(0));
    stroke(f, "ink", 0.4);
    ctx.beginPath();
    path(f, [[px, py], [px + pw * 0.6, py], [px + pw * 0.6, py + ph * 0.4], [px + pw, py + ph * 0.4], [px + pw, py + ph], [px, py + ph], [px, py]], g.layer(1));
    stroke(f, "beam", 0.95, 1.5);

    // 3 Described: the wording. 4 Priced: an amount per row, then the total.
    for (let i = 0; i < ROWS; i++) {
      const y = g.rowY(i);
      const words = g.layer(2) * ROWS - i;
      const price = g.layer(3) * ROWS - i;
      ctx.beginPath();
      if (words > 0) path(f, [[px + 9, y], [px + 9 + pw * (0.42 + ((i * 7) % 3) * 0.05), y]], Math.min(1, words));
      stroke(f, "ink", 0.5);
      ctx.beginPath();
      if (price > 0) path(f, [[x0 + w - pad, y], [x0 + w - pad - pw * (0.16 + ((i * 5) % 3) * 0.03), y]], Math.min(1, price));
      stroke(f, "ink", 0.85, 1.5);
    }
    ctx.beginPath();
    path(f, [[px, g.rowY(ROWS)], [x0 + w - pad, g.rowY(ROWS)]], g.layer(3));
    stroke(f, "accent", 0.9, 2);

    // 5 Exported: copies fan out behind the finished sheet.
    const out = g.layer(4);
    if (out > 0) {
      ctx.beginPath();
      for (const k of [1, 2]) {
        const d = 7 * k * out;
        path(f, [[x0 + d, y0 - d], [x0 + d, y0 - d + 0.01], [x0 + d + w, y0 - d], [x0 + d + w, y0 - d + h]], 1);
      }
      stroke(f, "accent", 0.8 * out);
    }
  },
  node: (i, f) => {
    const g = geometry(f);
    const row = i % ROWS;
    const first = i < ROWS;
    const px = g.x0 + g.w * 0.1;
    if (g.t < STEP + MOVE) {
      // Not measured yet: loose squares around the sheet.
      const a = i * 2.399;
      return {
        x: g.x + Math.cos(a + g.t * 0.25) * g.w * (0.75 + (i % 3) * 0.14),
        y: f.cy - f.h * 0.3 + Math.sin(a + g.t * 0.25) * g.h * (0.5 + (i % 4) * 0.05),
        size: 3,
        a: 0.6,
      };
    }
    // Three squares found on the plan make one row.
    return { x: px + 2, y: g.rowY(row), color: KINDS[row], size: 5, a: first ? 1 : 1 - during(g.t, STEP + MOVE + 0.8, STEP * 2) };
  },
};
