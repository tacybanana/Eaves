import { useEffect, useRef, useState } from 'react';

/**
 * Coalesce rapid state updates (such as range slider scrubbing) to at most one
 * update per animation frame so the UI remains responsive while heavy spatial
 * recomputations run smoothly.
 */
export function useRafScheduledValue<T>(value: T): T {
  const [committed, setCommitted] = useState<T>(value);
  const rafRef = useRef<number | null>(null);
  const latestRef = useRef<T>(value);

  useEffect(() => {
    latestRef.current = value;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setCommitted(latestRef.current);
    });

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [value]);

  return committed;
}
