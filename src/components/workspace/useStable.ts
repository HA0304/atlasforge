import { useCallback, useEffect, useRef } from 'react';

/** Stable function identity that always calls the latest closure (for memoised children / window listeners). */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  return useCallback((...args: A) => ref.current(...args), []);
}
