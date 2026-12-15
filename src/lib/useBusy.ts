import { useCallback, useRef, useState } from 'react';

/**
 * One tap, one save. `guard(fn)` ignores taps while `fn` is still running (a double-tap on a slow
 * connection would otherwise log the same expense twice), and `busy` is there to disable the button.
 */
export function useBusy(): [boolean, <T>(fn: () => Promise<T>) => Promise<T | undefined>] {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const guard = useCallback(async <T,>(fn: () => Promise<T>) => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, guard];
}
