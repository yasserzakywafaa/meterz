import { ColorKey, Frame, SceneDef, fillRect, lerp, line, loop, smooth, stroke, text } from "../draw";

/** File formats: drawings, models and schedules run along their own lines into one takeoff. */
const FILES = ["DWG", "DXF", "PDF", "RVT", "IFC", "XLSX"];
const PER_FILE = 5;
const ROWS = 6;
const KINDS: ColorKey[] = ["footing", "column", "beam", "slab", "footing", "beam"];
const FLOW = 5;

const geometry = (f: Frame) => {
  const step = (f.h * 1.9) / FILES.length;
  const box = Math.min(step * 0.74, 28);
  const sheetW = f.w * 0.62;
  return {
    step, box,
    fx: f.cx - f.w,
    fw: box * 1.75,
    y: (i: number) => f.cy + (i - (FILES.length - 1) / 2) * step,
    jx: f.cx + f.w * 0.12,
    sx: f.cx + f.w - sheetW,
    sheetW,
    sheetH: f.h * 1.5,
    rowY: (k: number) => f.cy - f.h * 0.75 + f.h * 1.5 * (0.2 + k * 0.12),
  };
};

export const files: SceneDef = {
  count: FILES.length * PER_FILE,
  ease: 1,
  still: 6,
  draw: (f) => {
    const g = geometry(f);
    const { ctx } = f;
    ctx.beginPath();
    FILES.forEach((_, i) => {
      line(f, g.fx + g.fw, g.y(i), g.jx, g.y(i));
      line(f, g.jx, g.y(i), g.jx, f.cy);
    });
    line(f, g.jx, f.cy, g.sx, f.cy);
    stroke(f, "ink", 0.28);
    FILES.forEach((name, i) => {
      const y = g.y(i) - g.box / 2;
      const fold = g.box * 0.3;
      ctx.beginPath();
      ctx.moveTo(g.fx, y);
      ctx.lineTo(g.fx + g.fw - fold, y);
      ctx.lineTo(g.fx + g.fw, y + fold);
      ctx.lineTo(g.fx + g.fw, y + g.box);
      ctx.lineTo(g.fx, y + g.box);
      ctx.closePath();
      ctx.fillStyle = f.colors.paper;
      ctx.globalAlpha = 1;
      ctx.fill();
      stroke(f, "ink", 0.6);
      text(f, name, g.fx + g.fw / 2, g.y(i) + 1, { align: "center", size: Math.min(11, g.box * 0.44), alpha: 0.85 });
    });

    // The takeoff they become: rows keep filling as squares arrive.
    const y0 = f.cy - g.sheetH / 2;
    fillRect(f, "paper", 1, g.sx, y0, g.sheetW, g.sheetH);
    ctx.beginPath();
    ctx.rect(g.sx, y0, g.sheetW, g.sheetH);
    stroke(f, "ink", 0.6, 1.5);
    fillRect(f, "accent", 0.9, g.sx + 10, y0 + g.sheetH * 0.07, g.sheetW * 0.4, 4);
    for (let k = 0; k < ROWS; k++) {
      const y = g.rowY(k);
      const p = smooth(loop(f.t - k * (FLOW / ROWS), FLOW) / 1.2);
      fillRect(f, KINDS[k], 0.95, g.sx + 10, y - 2.5, 5, 5);
      ctx.beginPath();
      line(f, g.sx + 22, y, g.sx + g.sheetW * 0.62, y);
      stroke(f, "ink", 0.25);
      ctx.beginPath();
      line(f, g.sx + g.sheetW - 10 - g.sheetW * 0.2 * p, y, g.sx + g.sheetW - 10, y);
      stroke(f, "ink", 0.85, 1.5);
    }
  },
  node: (i, f) => {
    const g = geometry(f);
    const file = i % FILES.length;
    const u = loop(f.t / FLOW + i / (FILES.length * PER_FILE) + file * 0.37, 1);
    const y = g.y(file);
    const start = g.fx + g.fw + 4;
    // Along its own line, down (or up) the collector, then into the sheet.
    const legs = [g.jx - start, Math.abs(y - f.cy), g.sx - g.jx - 2];
    let d = u * (legs[0] + legs[1] + legs[2]);
    const a = Math.min(1, u / 0.06, (1 - u) / 0.04);
    const color = KINDS[file];
    if (d < legs[0]) return { x: start + d, y, a, color };
    d -= legs[0];
    if (d < legs[1]) return { x: g.jx, y: lerp(y, f.cy, d / legs[1]), a, color };
    return { x: g.jx + d - legs[1], y: f.cy, a, color };
  },
};
