import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SaleView } from '../api';
import { SaleStatusCard } from './SaleStatusCard';

const NOW = Date.parse('2026-12-01T10:00:00.000Z');

function sale(overrides: Partial<SaleView>): SaleView {
  return {
    saleId: 'flash-sale-1',
    status: 'ACTIVE',
    startsAt: new Date(NOW - 60_000).toISOString(),
    endsAt: new Date(NOW + 3_600_000).toISOString(),
    totalStock: 100,
    stockLeft: 37,
    serverTime: new Date(NOW).toISOString(),
    ...overrides,
  };
}

describe('SaleStatusCard', () => {
  it('shows how many units are left while active', () => {
    render(<SaleStatusCard sale={sale({})} now={NOW} />);
    expect(screen.getByText(/37 of 100 left/i)).toBeInTheDocument();
    expect(screen.getByText(/live now/i)).toBeInTheDocument();
  });

  it('shows a countdown when the sale is upcoming', () => {
    render(
      <SaleStatusCard
        sale={sale({ status: 'UPCOMING', startsAt: new Date(NOW + 3_723_000).toISOString() })}
        now={NOW}
      />,
    );
    expect(screen.getByText(/starts in/i)).toBeInTheDocument();
    expect(screen.getByText('01:02:03')).toBeInTheDocument();
  });

  it('shows days once the countdown exceeds 24 hours', () => {
    const ms = ((3 * 24 + 4) * 3600 + 5 * 60 + 6) * 1000;
    render(
      <SaleStatusCard
        sale={sale({ status: 'UPCOMING', startsAt: new Date(NOW + ms).toISOString() })}
        now={NOW}
      />,
    );
    expect(screen.getByText('3d 04:05:06')).toBeInTheDocument();
  });

  it('marks the sale as sold out', () => {
    render(<SaleStatusCard sale={sale({ status: 'SOLD_OUT', stockLeft: 0 })} now={NOW} />);
    expect(screen.getByText(/sold out/i)).toBeInTheDocument();
  });

  it('marks the sale as ended', () => {
    render(<SaleStatusCard sale={sale({ status: 'ENDED' })} now={NOW} />);
    expect(screen.getByText(/sale ended/i)).toBeInTheDocument();
  });

  it('renders one cell per unit with sold units marked', () => {
    render(<SaleStatusCard sale={sale({ totalStock: 10, stockLeft: 4 })} now={NOW} />);
    const grid = screen.getByRole('img', { name: /6 of 10 units sold/i });
    expect(grid.querySelectorAll('[data-sold="true"]')).toHaveLength(6);
    expect(grid.querySelectorAll('[data-sold="false"]')).toHaveLength(4);
  });
});
