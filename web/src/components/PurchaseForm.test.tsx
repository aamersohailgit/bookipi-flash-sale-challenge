import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { OutcomeCode } from '../messages';
import { PurchaseForm } from './PurchaseForm';

function renderForm(
  status: 'UPCOMING' | 'ACTIVE' | 'SOLD_OUT' | 'ENDED' = 'ACTIVE',
  verified = true,
  onPurchase = vi.fn<() => Promise<OutcomeCode>>().mockResolvedValue('SECURED'),
) {
  render(<PurchaseForm saleStatus={status} verified={verified} onPurchase={onPurchase} />);
  return { onPurchase, button: screen.getByRole('button', { name: /buy now/i }) };
}

describe('PurchaseForm', () => {
  it('disables Buy now until the rider is verified', () => {
    expect(renderForm('ACTIVE', false).button).toBeDisabled();
  });

  it.each(['UPCOMING', 'SOLD_OUT', 'ENDED'] as const)(
    'disables Buy now when the sale is %s',
    (status) => {
      expect(renderForm(status).button).toBeDisabled();
    },
  );

  it('buys and shows the success message', async () => {
    const { button, onPurchase } = renderForm();
    await userEvent.click(button);
    expect(onPurchase).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent(/yours/i);
  });

  it.each<[OutcomeCode, RegExp]>([
    ['ALREADY_PURCHASED', /email or phone/i],
    ['SOLD_OUT', /sold out/i],
    ['SERVICE_UNAVAILABLE', /try again/i],
    ['VERIFICATION_REQUIRED', /verify/i],
  ])('shows the %s message', async (code, text) => {
    const { button } = renderForm('ACTIVE', true, vi.fn().mockResolvedValue(code));
    await userEvent.click(button);
    expect(await screen.findByRole('status')).toHaveTextContent(text);
  });

  it('sends only one request on a double click', async () => {
    let resolve!: (code: OutcomeCode) => void;
    const onPurchase = vi.fn(() => new Promise<OutcomeCode>((r) => (resolve = r)));
    const { button } = renderForm('ACTIVE', true, onPurchase);

    await userEvent.dblClick(button);
    expect(onPurchase).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    resolve('SECURED');
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });
});
