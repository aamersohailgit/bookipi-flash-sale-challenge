import { useState } from 'react';
import type { OrderStatus } from '../api';

interface Props {
  lookup: () => Promise<{ status: OrderStatus }>;
}

const TEXT: Record<OrderStatus, string> = {
  CONFIRMED: 'Booking confirmed. Your Shotgun 650 is saved to your account.',
  PENDING: 'Your bike is reserved and the booking is being confirmed.',
  NONE: 'No order found for this email and phone.',
};

export function OrderLookup({ lookup }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function check() {
    setLoading(true);
    try {
      setText(TEXT[(await lookup()).status]);
    } catch {
      setText("We couldn't check your order right now. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="lookup">
      <button className="lookup__button" type="button" onClick={check} disabled={loading}>
        {loading ? 'Checking…' : 'Check my order'}
      </button>
      {text && (
        <p className="lookup__text" aria-live="polite">
          {text}
        </p>
      )}
    </div>
  );
}
