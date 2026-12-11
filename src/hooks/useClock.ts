"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Color } from "@/lib/chess-utils";

/** Accurate local clock using performance.now(), with increment support. */
export function useClock(onFlag: (c: Color) => void) {
  const state = useRef({ w: 0, b: 0, running: null as Color | null, last: 0, enabled: false });
  const [times, setTimes] = useState({ w: 0, b: 0 });
  const [enabled, setEnabled] = useState(false);
  const flagRef = useRef(onFlag);
  useEffect(() => {
    flagRef.current = onFlag;
  });

  const tick = useCallback(() => {
    const s = state.current;
    if (s.running) {
      const now = performance.now();
      s[s.running] -= now - s.last;
      s.last = now;
      if (s[s.running] <= 0) {
        const c = s.running;
        s[c] = 0;
        s.running = null;
        setTimes({ w: s.w, b: s.b });
        flagRef.current(c);
        return;
      }
    }
    if (s.enabled) setTimes((t) => (Math.abs(t.w - s.w) > 50 || Math.abs(t.b - s.b) > 50 || t.w !== Math.round(s.w) ? { w: s.w, b: s.b } : t));
  }, []);

  useEffect(() => {
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [tick]);

  const reset = useCallback((ms: number | null) => {
    const s = state.current;
    s.enabled = ms !== null;
    setEnabled(s.enabled);
    s.w = s.b = ms ?? 0;
    s.running = null;
    setTimes({ w: s.w, b: s.b });
  }, []);

  const setRunning = useCallback(
    (c: Color | null) => {
      tick();
      const s = state.current;
      s.running = s.enabled ? c : null;
      s.last = performance.now();
    },
    [tick],
  );

  const add = useCallback((c: Color, ms: number) => {
    state.current[c] += ms;
    setTimes({ w: state.current.w, b: state.current.b });
  }, []);

  return { times, enabled, reset, setRunning, add, tick };
}
