import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { IdentityApi } from '../api';
import { VerifyPanel } from './VerifyPanel';

function fakeApi(overrides: Partial<IdentityApi> = {}): IdentityApi {
  return {
    requestCode: vi.fn().mockResolvedValue({ maskedPhone: '•••• 0001', demoCode: '482913' }),
    verifyCode: vi.fn().mockResolvedValue({ pass: 'p.s', maskedPhone: '•••• 0001' }),
    ...overrides,
  };
}

async function fillDetails() {
  await userEvent.type(screen.getByLabelText(/email/i), 'rider.a@demo.in');
  await userEvent.type(screen.getByLabelText(/mobile number/i), '+91 98765 00001');
  await userEvent.click(screen.getByRole('button', { name: /send code/i }));
}

describe('VerifyPanel', () => {
  it('sends a code and shows the demo code on screen', async () => {
    const api = fakeApi();
    render(<VerifyPanel api={api} onVerified={vi.fn()} />);
    await fillDetails();

    expect(api.requestCode).toHaveBeenCalledWith('rider.a@demo.in', '+91 98765 00001');
    expect(await screen.findByText(/demo code/i)).toHaveTextContent('482913');
  });

  it('verifies the code and hands the rider pass back', async () => {
    const onVerified = vi.fn();
    const api = fakeApi();
    render(<VerifyPanel api={api} onVerified={onVerified} />);
    await fillDetails();
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '482913');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));

    expect(api.verifyCode).toHaveBeenCalledWith('rider.a@demo.in', '+91 98765 00001', '482913');
    expect(onVerified).toHaveBeenCalledWith({
      email: 'rider.a@demo.in',
      maskedPhone: '•••• 0001',
      pass: 'p.s',
    });
  });

  it('explains a bad phone number', async () => {
    render(
      <VerifyPanel
        api={fakeApi({ requestCode: vi.fn().mockResolvedValue({ error: 'INVALID_PHONE' }) })}
        onVerified={vi.fn()}
      />,
    );
    await fillDetails();
    expect(await screen.findByRole('alert')).toHaveTextContent(/mobile number/i);
  });

  it('explains a wrong code without leaving the code step', async () => {
    render(
      <VerifyPanel
        api={fakeApi({ verifyCode: vi.fn().mockResolvedValue({ error: 'INVALID_CODE' }) })}
        onVerified={vi.fn()}
      />,
    );
    await fillDetails();
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '000000');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/doesn't match/i);
    expect(screen.getByLabelText(/6-digit code/i)).toBeInTheDocument();
  });
});
