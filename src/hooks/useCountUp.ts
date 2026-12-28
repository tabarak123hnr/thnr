import { useEffect, useRef, useState } from "react";

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

export function useCountUp(
  target: number,
  {
    duration = 1200,
    enabled = true,
  }: { duration?: number; enabled?: boolean } = {},
) {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const [value, setValue] = useState(0);
  const currentRef = useRef(0);
  const introDoneRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    const from = introDoneRef.current ? currentRef.current : 0;
    const ms = introDoneRef.current ? Math.min(420, duration) : duration;

    if (from === safeTarget) {
      currentRef.current = safeTarget;
      if (safeTarget !== 0) introDoneRef.current = true;
      return;
    }

    let frame = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const next = from + (safeTarget - from) * easeOutCubic(t);
      currentRef.current = next;
      setValue(next);
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        introDoneRef.current = true;
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [safeTarget, duration, enabled]);

  return enabled ? value : safeTarget;
}
