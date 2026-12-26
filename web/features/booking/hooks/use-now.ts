import { useEffect, useState } from 'react';

/** Draws again four times a second, so a countdown is never more than a moment behind. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}
