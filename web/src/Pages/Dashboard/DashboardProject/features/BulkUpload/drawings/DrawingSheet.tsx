import { Box, Button, ButtonGroup, Typography } from "@mui/material";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import type { Drawing, DrawingElement, DrawingShape } from "src/shared/types/drawing";
import type { SteelBox } from "src/shared/types/steel";
import { elementPalette, fontMono } from "src/application/shared/themes";
import { boxOf, shapeAt } from "./drawingFacts";

/** A drawing is white paper in both colour modes, so its colours are always the ones for a light page. */
const INK = elementPalette.light;
const ZOOMS = [1, 1.5, 2, 3, 4, 6];
/** large shapes first, so that the small ones on top of them can be clicked */
const LAYERS: DrawingElement[] = ["slab", "stair", "footing", "tie_beam", "beam", "wall", "column"];

const d = (points: readonly (readonly [number, number])[], close = true) => `M${points.map((p) => p.join(" ")).join("L")}${close ? "Z" : ""}`;
const pathOf = (s: DrawingShape) => d(s.points, !s.line) + (s.holes ?? []).map((h) => d(h)).join("");

interface DrawingSheetProps {
  drawing: Drawing;
  /** the element in its colour while the rest steps back; null: every element in its own colour */
  element: DrawingElement | null;
  /** the places of the row that is open beside the drawing */
  places: SteelBox[];
  /** the mark of that row */
  mark: string;
  onPick: (shape: DrawingShape) => void;
}

/** The drawing itself, with the chosen element in its colour and everything else dimmed. Look, zoom and click. */
const DrawingSheet = ({ drawing, element, places, mark, onPick }: DrawingSheetProps) => {
  const { t } = useTranslation("dashboard");
  const frame = useRef<HTMLDivElement>(null);
  const mask = useId();
  /** width of the whole drawing at 100%: as large as fits, in both directions */
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [x0, y0, x1, y1] = drawing.clip;
  const [w, h] = [x1 - x0, y1 - y0];

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setWidth(Math.max(1, Math.min(el.clientWidth, el.clientHeight * (w / h))));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [w, h]);

  const shapes = useMemo(() => [...drawing.shapes].sort((a, b) => LAYERS.indexOf(a.element) - LAYERS.indexOf(b.element)), [drawing]);
  const active = element ? shapes.filter((s) => s.element === element) : shapes;
  /** the open row: whole shapes where they are known, else the place where its bars are written */
  const chosen = useMemo(() => {
    const own = shapes.filter((s) => s.element === element);
    const found = places.map((p) => shapeAt(own, p) ?? p);
    return { shapes: new Set(found.filter((f): f is DrawingShape => !Array.isArray(f))), boxes: found.filter((f): f is SteelBox => Array.isArray(f)) };
  }, [shapes, element, places]);
  const picking = places.length > 0;

  const perPt = (width * zoom) / w;
  const px = 1 / (perPt || 1);

  // one place: close enough to read what is written there. Several: the whole drawing
  const one = places.length === 1 ? places[0] : null;
  useEffect(() => {
    if (one && zoom < 2) setZoom(2);
    if (places.length > 1) setZoom(1);
  }, [places]);
  useEffect(() => {
    const el = frame.current;
    if (!el || !one || !width) return;
    el.scrollTo({
      left: ((one[0] + one[2]) / 2 - x0) * perPt - el.clientWidth / 2,
      top: ((one[1] + one[3]) / 2 - y0) * perPt - el.clientHeight / 2,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [one, perPt]);

  /** a mouse drags the drawing; a finger scrolls it anyway. A drag is no click on a shape. */
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const grab = (e: React.PointerEvent) => {
    const el = frame.current;
    drag.current = e.pointerType === "mouse" && el ? { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false } : null;
  };
  const move = (e: React.PointerEvent) => {
    const from = drag.current;
    if (!from || !frame.current || !e.buttons) return;
    if (Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) > 4) from.moved = true;
    if (from.moved) frame.current.scrollTo(from.left - (e.clientX - from.x), from.top - (e.clientY - from.y));
  };

  const step = (by: number) => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + by))]);
  const drawn = drawing.images.length === 0;
  const first = picking ? [...chosen.shapes][0] : undefined;
  const label = mark && (first ? boxOf(first.points) : chosen.boxes[0]);

  if (drawn && !drawing.shapes.length)
    return (
      <Typography variant="body2" color="textSecondary" sx={{ p: 2 }}>
        {t("bulkUpload.drawings.noPicture")}
      </Typography>
    );

  return (
    <Box sx={{ position: "relative", height: "100%" }} data-drawing={drawing.sheet} data-drawing-element={element ?? "all"}>
      {/* a drawing reads left to right in every language */}
      <Box ref={frame} dir="ltr" tabIndex={0} role="group" aria-label={t("bulkUpload.drawings.drawing")} onPointerDown={grab} onPointerMove={move} sx={{ cursor: zoom > 1 ? "grab" : undefined, height: "100%", overflow: "auto", bgcolor: "common.white", display: "flex" }}>
        <Box sx={{ position: "relative", m: "auto", flexShrink: 0 }} style={{ width: width * zoom, height: (width * zoom * h) / w }}>
          {drawing.images.map(({ src, clip }, i) => (
            <Box
              key={i}
              component="img"
              src={src}
              alt=""
              draggable={false}
              sx={{ position: "absolute", display: "block" }}
              style={{ left: `${((clip[0] - x0) / w) * 100}%`, top: `${((clip[1] - y0) / h) * 100}%`, width: `${((clip[2] - clip[0]) / w) * 100}%`, height: `${((clip[3] - clip[1]) / h) * 100}%` }}
            />
          ))}
          {width > 1 && (
            <Box component="svg" viewBox={`${x0} ${y0} ${w} ${h}`} sx={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
              {element && !drawn && active.length > 0 && (
                <>
                  <mask id={mask}>
                    <rect x={x0} y={y0} width={w} height={h} fill="#fff" />
                    {active.map((s, i) => (
                      <path key={i} d={pathOf(s)} fillRule="evenodd" fill={s.line ? "none" : "#000"} stroke="#000" strokeWidth={(s.line ? 9 : 2) * px} />
                    ))}
                  </mask>
                  <rect x={x0} y={y0} width={w} height={h} fill="#fff" fillOpacity={0.66} mask={`url(#${mask})`} data-veil />
                </>
              )}
              {drawn && element && shapes.filter((s) => s.element !== element).map((s, i) => <path key={i} d={pathOf(s)} fill="none" stroke={INK.slab} strokeOpacity={0.35} strokeWidth={px} />)}
              {active.map((s, i) => {
                const color = INK[s.element];
                const on = chosen.shapes.has(s);
                const big = s.element === "slab" || s.table;
                const fill = on ? 0.5 : (big ? 0.24 : 0.34) * (picking ? 0.45 : 1) * (element ? 1 : 0.8);
                return (
                  <path
                    key={i}
                    d={pathOf(s)}
                    fillRule="evenodd"
                    fill={s.line ? "none" : color}
                    fillOpacity={fill}
                    stroke={color}
                    strokeOpacity={picking && !on ? 0.5 : 1}
                    strokeWidth={(s.line ? (on ? 9 : 6) : on ? 3 : element ? 1.75 : 1.25) * px}
                    strokeDasharray={s.place ? `${5 * px} ${3 * px}` : undefined}
                    onClick={() => !drag.current?.moved && onPick(s)}
                    style={{ cursor: "pointer", mixBlendMode: "multiply" }}
                    data-shape={s.element}
                  >
                    <title>{[t(`bulkUpload.steel.element.${s.element}`), s.mark].filter(Boolean).join(" ")}</title>
                  </path>
                );
              })}
              {element &&
                chosen.boxes.map(([a, b, c, e], i) => (
                  <rect key={i} x={a - 4} y={b - 4} width={c - a + 8} height={e - b + 8} fill={INK[element]} fillOpacity={0.28} stroke={INK[element]} strokeWidth={2.5 * px} style={{ pointerEvents: "none", mixBlendMode: "multiply" }} />
                ))}
              {element && label && (
                <g style={{ pointerEvents: "none" }}>
                  <rect x={label[0]} y={label[1] - 21 * px} width={(mark.length * 7.8 + 12) * px} height={19 * px} fill={INK[element]} />
                  <text x={label[0] + 6 * px} y={label[1] - 7 * px} fontSize={13 * px} fontFamily={fontMono} fontWeight={600} fill="#fff">
                    {mark}
                  </text>
                </g>
              )}
            </Box>
          )}
        </Box>
      </Box>
      <ButtonGroup size="small" variant="contained" color="inherit" dir="ltr" aria-label={t("bulkUpload.steel.zoom")} sx={{ position: "absolute", bottom: 12, insetInlineEnd: 12, boxShadow: 1, "& .MuiButton-root": { bgcolor: "background.paper", color: "text.primary", minWidth: 36, "&.Mui-disabled": { bgcolor: "background.paper", color: "text.disabled" } } }}>
        <Button aria-label={t("bulkUpload.steel.zoomOut")} disabled={zoom === ZOOMS[0]} onClick={() => step(-1)}>
          −
        </Button>
        <Button onClick={() => setZoom(1)} sx={{ fontVariantNumeric: "tabular-nums" }}>
          {Math.round(zoom * 100)}%
        </Button>
        <Button aria-label={t("bulkUpload.steel.zoomIn")} disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}>
          +
        </Button>
      </ButtonGroup>
    </Box>
  );
};

export default DrawingSheet;
