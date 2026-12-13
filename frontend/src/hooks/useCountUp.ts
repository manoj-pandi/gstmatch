"use client";

import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "./useLoopingClock";

// Goes from 0 to 1 over `durationMs`, fast at first and slowing at the end.
// Multiply a number by it to make that number count up:
//   const progress = useCountUp(1200);
//   formatINR(24800 * progress)
// It starts when the component mounts. With reduced motion it is 1 straight away.
export function useCountUp(durationMs: number) {
  const reducedMotion = usePrefersReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const startedAt = performance.now();
    let frame = 0;

    function tick(now: number) {
      const linear = Math.min(1, (now - startedAt) / durationMs);
      const easeOut = 1 - Math.pow(1 - linear, 3);
      setProgress(easeOut);
      if (linear < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [durationMs, reducedMotion]);

  return reducedMotion ? 1 : progress;
}
