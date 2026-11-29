import { useEffect, useState } from 'react';
import { api, type SaleView } from '../api';

const POLL_MS = 2_000;

/**
 * Polls the sale status and ticks a clock aligned to the server's time, so countdowns are
 * correct even if the visitor's device clock is wrong.
 */
export function useSaleStatus() {
  const [sale, setSale] = useState<SaleView | null>(null);
  const [error, setError] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const next = await api.getSale();
        if (!active) return;
        setSale(next);
        setOffsetMs(Date.parse(next.serverTime) - Date.now());
        setError(false);
      } catch {
        if (active) setError(true);
      }
    };
    void load();
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      active = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  return { sale, error, now: now + offsetMs };
}
