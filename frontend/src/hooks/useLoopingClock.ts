"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const TICK_MS = 100;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Is "reduce motion" turned on in the person's OS settings?
// useSyncExternalStore keeps this in step if they change the setting.
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(REDUCED_MOTION_QUERY);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false, // on the server we can't know, so assume motion is fine
  );
}

// A clock for the demo animations. `ms` counts up every 100 ms and goes back
// to 0 after `loopMs`. Components turn `ms` into what to show, for example
// "show row 2 once ms >= 3200".
//
// The clock stops while `running` is false, and never starts for people who
// prefer reduced motion (those components show their finished state instead).
export function useLoopingClock(loopMs: number, running = true) {
  const [ms, setMs] = useState(0);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (!running || reducedMotion) return;
    const timer = setInterval(() => {
      setMs((previous) => (previous + TICK_MS) % loopMs);
    }, TICK_MS);
    // Next.js hides pages you navigate away from instead of removing them,
    // so this cleanup also runs then and the timer stops.
    return () => clearInterval(timer);
  }, [loopMs, running, reducedMotion]);

  return { ms, setMs, reducedMotion };
}
