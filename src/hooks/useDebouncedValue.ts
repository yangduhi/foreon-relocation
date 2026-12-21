import { useEffect, useState } from 'react';

/** Returns true when a debounced value should flush immediately without waiting. */
export function shouldFlushDebouncedImmediately<T>(value: T, delayMs: number): boolean {
  return delayMs <= 0 || value === '';
}

/**
 * Delays updating the returned value until `delayMs` has elapsed since the
 * last change. Empty-string resets flush immediately so clearing a search box
 * feels instantaneous.
 */
export function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (shouldFlushDebouncedImmediately(value, delayMs)) {
      setDebounced(value);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
