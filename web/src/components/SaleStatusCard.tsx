import type { SaleView } from '../api';

interface Props {
  sale: SaleView;
  /** Current time on the server's clock (client time corrected by the measured offset). */
  now: number;
}

const MAX_CELLS = 200;

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const parts = [Math.floor((total % 86_400) / 3600), Math.floor((total % 3600) / 60), total % 60];
  const clock = parts.map((n) => String(n).padStart(2, '0')).join(':');
  return days > 0 ? `${days}d ${clock}` : clock;
}

function headline(sale: SaleView, now: number) {
  switch (sale.status) {
    case 'UPCOMING':
      return (
        <p className="sale__state sale__state--upcoming">
          Starts in{' '}
          <time className="sale__countdown">
            {formatCountdown(Date.parse(sale.startsAt) - now)}
          </time>
        </p>
      );
    case 'ACTIVE':
      return (
        <p className="sale__state sale__state--active">
          Live now, ends in <time>{formatCountdown(Date.parse(sale.endsAt) - now)}</time>
        </p>
      );
    case 'SOLD_OUT':
      return <p className="sale__state sale__state--closed">Sold out</p>;
    case 'ENDED':
      return <p className="sale__state sale__state--closed">Sale ended</p>;
  }
}

/** One cell per unit (grouped when stock is large), so scarcity is visible at a glance. */
function UnitGrid({ total, left }: { total: number; left: number }) {
  const sold = total - left;
  const cells = Math.min(total, MAX_CELLS);
  const soldCells = Math.round((sold / total) * cells);
  return (
    <div className="units" role="img" aria-label={`${sold} of ${total} units sold`}>
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className="units__cell" data-sold={i < soldCells} />
      ))}
    </div>
  );
}

export function SaleStatusCard({ sale, now }: Props) {
  return (
    <section className="sale" aria-label="Sale status">
      {headline(sale, now)}
      <UnitGrid total={sale.totalStock} left={sale.stockLeft} />
      <p className="sale__stock">
        {sale.stockLeft} of {sale.totalStock} left
      </p>
    </section>
  );
}
