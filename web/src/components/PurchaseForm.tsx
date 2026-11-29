import { useRef, useState } from 'react';
import type { SaleStatus } from '../api';
import { messageFor, type OutcomeCode } from '../messages';

interface Props {
  saleStatus: SaleStatus | undefined;
  verified: boolean;
  onPurchase: () => Promise<OutcomeCode>;
  onOutcome?: (code: OutcomeCode) => void;
}

/** Step 2 of 2: one click, one atomic decision on the server. */
export function PurchaseForm({ saleStatus, verified, onPurchase, onOutcome }: Props) {
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<OutcomeCode | null>(null);
  // Guards against double submits before React re-renders the disabled button.
  const inFlight = useRef(false);

  const canBuy = saleStatus === 'ACTIVE' && verified && !pending;

  async function buy() {
    if (!canBuy || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      const code = await onPurchase();
      setOutcome(code);
      onOutcome?.(code);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const message = outcome ? messageFor(outcome) : null;

  return (
    <div className="purchase">
      <button className="purchase__button" type="button" onClick={buy} disabled={!canBuy}>
        {pending ? 'Booking…' : 'Buy now'}
      </button>
      <div role="status" aria-live="polite" className="purchase__status">
        {message && <p className={`outcome outcome--${message.tone}`}>{message.text}</p>}
      </div>
    </div>
  );
}
