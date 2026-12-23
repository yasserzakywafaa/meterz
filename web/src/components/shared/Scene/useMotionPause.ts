import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "meterz-motion";
const EVENT = "meterz-motion-change";

/** The choice for this page when storage is blocked. */
let memoryPaused = false;

const readPaused = () => {
  try {
    return window.localStorage.getItem(KEY) === "paused";
  } catch {
    return memoryPaused;
  }
};

/**
 * Pause state of the animated scenes (WCAG 2.2.2): one choice for the whole site, remembered in
 * the browser. `pausedRef` is for the animation loops.
 */
export const useMotionPause = () => {
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);

  useEffect(() => {
    const sync = (event?: Event) => {
      // A click on this page says what it chose, even if storage refused to keep it.
      const chosen = event instanceof CustomEvent ? event.detail : undefined;
      pausedRef.current = typeof chosen === "boolean" ? chosen : readPaused();
      setPaused(pausedRef.current);
    };
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = useCallback(() => {
    const next = !pausedRef.current;
    memoryPaused = next;
    try {
      if (next) window.localStorage.setItem(KEY, "paused");
      else window.localStorage.removeItem(KEY);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  }, []);

  return { paused, pausedRef, toggle };
};
