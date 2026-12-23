import { useEffect, useRef } from "react";

import { ColorKey, Frame, SceneDef } from "./draw";
import { useMotionPause } from "./useMotionPause";

/** The hairline grid behind every scene, and how far it bends away from the pointer. */
const GRID = 48;
const GRID_STEP = 24;
const BEND_RADIUS = 160;
const BEND_PX = 10;

const COLOR_VARS: Record<ColorKey, [name: string, fallback: string]> = {
  ink: ["--mui-palette-text-primary", "#15212B"],
  accent: ["--mui-palette-primary-main", "#1B4B9B"],
  footing: ["--el-footing", "#B4472A"],
  column: ["--el-column", "#0B766A"],
  beam: ["--el-beam", "#2F66C4"],
  slab: ["--el-slab", "#5C6B77"],
  error: ["--mui-palette-error-main", "#B42318"],
  paper: ["--mui-palette-background-paper", "#FFFFFF"],
};

interface Options {
  labels: string[];
  rtl: boolean;
  /** Draw the figure on the end half of the box, beside text, instead of centred. */
  beside: boolean;
}

/**
 * Plays one canvas scene by SwissLII's motion rules: it starts when the browser is idle, runs only
 * while on screen in a visible tab, at 30 fps on touch screens, stops on the visitor's pause, and
 * shows one finished still frame when they prefer reduced motion. Colours follow the theme.
 */
export const useScene = (scene: SceneDef, { labels, rtl, beside }: Options) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { paused, pausedRef, toggle } = useMotionPause();
  const control = useRef<{ play: () => void; pause: () => void; redraw: () => void } | null>(null);
  const labelsRef = useRef(labels);

  // The labels are a new array on every render: compare what they say.
  const labelsKey = labels.join("\n");
  useEffect(() => {
    labelsRef.current = labels;
    control.current?.redraw();
  }, [labelsKey]);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    // The pointer bends the grid over the text beside the scene as well.
    const surface = host?.parentElement ?? host;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !surface || !ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motionQuery.matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const frameMs = coarse ? 1000 / 30 : 0;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let layered = false;
    let raf = 0;
    let visible = false;
    let started = false;
    let last = 0;
    let lastDraw = 0;
    // Played time only: it does not run while paused, hidden or off screen.
    let elapsed = 0;
    let nodes: { x: number; y: number }[] = [];
    const colors = {} as Record<ColorKey, string>;
    let sans = "sans-serif";
    const pointer = { x: 0, y: 0, active: false };
    const bend = { x: 0, y: 0, k: 0 };

    const readTheme = () => {
      const css = getComputedStyle(document.documentElement);
      for (const key of Object.keys(COLOR_VARS) as ColorKey[]) {
        const [name, fallback] = COLOR_VARS[key];
        colors[key] = css.getPropertyValue(name).trim() || fallback;
      }
      sans = getComputedStyle(document.body).fontFamily || sans;
    };

    const drawGrid = () => {
      ctx.strokeStyle = colors.ink;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.07;
      ctx.beginPath();
      for (let x = 0.5; x <= width; x += GRID) {
        if (bend.k < 0.01 || Math.abs(x - bend.x) >= BEND_RADIUS) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          continue;
        }
        for (let y = 0; y <= height + GRID_STEP; y += GRID_STEP) {
          const dx = x - bend.x;
          const distance = Math.hypot(dx, y - bend.y);
          const push =
            distance < BEND_RADIUS ? (dx / (distance + 1)) * (1 - distance / BEND_RADIUS) * BEND_PX * bend.k : 0;
          if (y === 0) ctx.moveTo(x + push, y);
          else ctx.lineTo(x + push, y);
        }
      }
      for (let y = 0.5; y <= height; y += GRID) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    };

    /** `dt` 0 redraws in place; `settle` puts every square on its target. */
    const paint = (dt: number, settle = false) => {
      if (!width || !height) return;
      ctx.setTransform(rtl ? -dpr : dpr, 0, 0, dpr, rtl ? width * dpr : 0, 0);
      ctx.clearRect(0, 0, width, height);

      const pull = 1 - Math.pow(0.88, dt * 60);
      bend.x += (pointer.x - bend.x) * pull;
      bend.y += (pointer.y - bend.y) * pull;
      bend.k += ((pointer.active && !reduced ? 1 : 0) - bend.k) * pull;
      drawGrid();

      // Beside text: the end half of the page's column. In a band of its own: centred.
      const column = Math.min(width - 48, 1152);
      const frame: Frame = {
        ctx,
        t: reduced ? scene.still : elapsed,
        cx: layered && beside ? width / 2 + column * 0.27 : width / 2,
        cy: height / 2,
        w: layered && beside ? column * 0.22 : Math.min(width * 0.42, 280),
        h: Math.min(height * 0.36, 190),
        colors,
        mono: '"Plex Mono", ui-monospace, monospace',
        sans,
        rtl,
        labels: labelsRef.current,
      };
      scene.draw(frame);

      const follow = reduced || settle ? 1 : 1 - Math.pow(1 - (scene.ease ?? 0.09), dt * 60);
      nodes.forEach((n, i) => {
        const target = scene.node(i, frame);
        const alpha = target.a ?? 1;
        const step = alpha < 0.05 ? 1 : follow;
        n.x += (target.x - n.x) * step;
        n.y += (target.y - n.y) * step;
        const size = target.size ?? 4;
        ctx.fillStyle = colors[target.color ?? "ink"];
        ctx.globalAlpha = 0.9 * alpha;
        ctx.fillRect(n.x - size / 2, n.y - size / 2, size, size);
      });
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const rect = host.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      layered = getComputedStyle(host).position === "absolute";
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (!nodes.length) {
        nodes = Array.from({ length: scene.count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
        }));
      }
      if (!raf) paint(0, reduced || pausedRef.current);
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (frameMs && now - lastDraw < frameMs) return;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      elapsed += dt;
      last = now;
      lastDraw = now;
      paint(dt);
    };
    const play = () => {
      if (reduced || pausedRef.current || raf || !started || !visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const pause = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const redraw = () => {
      if (started && !raf) paint(0);
    };
    control.current = { play, pause, redraw };

    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.x = rtl ? rect.right - e.clientX : e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      if (!pointer.active && bend.k < 0.01) {
        bend.x = pointer.x;
        bend.y = pointer.y;
      }
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };
    const onVisibility = () => (document.hidden ? pause() : play());
    const onMotionChange = () => {
      reduced = motionQuery.matches;
      if (reduced) {
        pause();
        paint(0);
      } else play();
    };

    const resizeObserver = new ResizeObserver(resize);
    const viewObserver = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting;
        if (visible) play();
        else pause();
      },
      { threshold: 0.15 },
    );
    // The colour scheme is a class on <html>.
    const themeObserver = new MutationObserver(() => {
      readTheme();
      redraw();
    });

    const start = () => {
      readTheme();
      // Paused on an earlier visit: show the finished figure, not an empty first frame.
      if (pausedRef.current) elapsed = scene.still;
      resize();
      started = true;
      canvas.style.opacity = "1";
      resizeObserver.observe(host);
      viewObserver.observe(host);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      if (!coarse) {
        surface.addEventListener("pointermove", onMove, { passive: true });
        surface.addEventListener("pointerleave", onLeave);
      }
      document.addEventListener("visibilitychange", onVisibility);
      motionQuery.addEventListener("change", onMotionChange);
      // The canvas is the only user of Plex Mono on some pages: ask for it, then redraw.
      document.fonts?.load('11px "Plex Mono"').then(redraw, () => undefined);
    };
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(start, { timeout: 1500 })
      : window.setTimeout(start, 300);

    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      pause();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      themeObserver.disconnect();
      surface.removeEventListener("pointermove", onMove);
      surface.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
      control.current = null;
    };
  }, [scene, rtl, beside, pausedRef]);

  useEffect(() => {
    if (paused) control.current?.pause();
    else control.current?.play();
  }, [paused]);

  return { ref, paused, toggle };
};
