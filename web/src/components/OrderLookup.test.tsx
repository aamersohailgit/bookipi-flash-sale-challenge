import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { OrderStatus } from '../api';
import { OrderLookup } from './OrderLookup';

describe('OrderLookup', () => {
  it.each<[OrderStatus, RegExp]>([
    ['CONFIRMED', /confirmed/i],
    ['PENDING', /being confirmed/i],
    ['NONE', /no order/i],
  ])('shows the %s order status for the user', async (status, text) => {
    const lookup = vi.fn().mockResolvedValue({ userId: 'alice', status });
    render(<OrderLookup lookup={lookup} />);

    await userEvent.click(screen.getByRole('button', { name: /check my order/i }));

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('explains when the lookup fails', async () => {
    render(<OrderLookup lookup={vi.fn().mockRejectedValue(new Error('x'))} />);
    await userEvent.click(screen.getByRole('button', { name: /check my order/i }));
    expect(await screen.findByText(/couldn't check/i)).toBeInTheDocument();
  });
});
