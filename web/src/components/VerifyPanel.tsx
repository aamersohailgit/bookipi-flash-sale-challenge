import { useId, useState, type FormEvent } from 'react';
import type { IdentityApi, Rider } from '../api';
import { messageFor, type ErrorCode } from '../messages';

interface Props {
  api: IdentityApi;
  onVerified: (rider: Rider) => void;
}

/**
 * Step 1 of 2: prove you own an email and a phone (demo OTP). Riders do this before bookings
 * open, so the 12:00 rush only hits the fast purchase path.
 */
export function VerifyPanel({ api, onVerified }: Props) {
  const ids = { email: useId(), phone: useId(), code: useId() };
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [demoCode, setDemoCode] = useState<string>();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.requestCode(email.trim(), phone.trim());
    setBusy(false);
    if ('error' in res) return setError(res.error);
    setDemoCode(res.demoCode);
    setStep('code');
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.verifyCode(email.trim(), phone.trim(), code.trim());
    setBusy(false);
    if ('error' in res) return setError(res.error);
    onVerified({ email: email.trim().toLowerCase(), maskedPhone: res.maskedPhone, pass: res.pass });
  }

  return (
    <section className="verify" aria-label="Verify your identity">
      <h2 className="verify__title">Verify to book</h2>
      <p className="verify__hint">One bike per rider, checked by email and mobile number.</p>

      {step === 'details' ? (
        <form className="verify__form" onSubmit={sendCode}>
          <label htmlFor={ids.email}>Email</label>
          <input
            id={ids.email}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="rider@example.com"
            autoComplete="email"
            required
          />
          <label htmlFor={ids.phone}>Mobile number</label>
          <input
            id={ids.phone}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            autoComplete="tel"
            required
          />
          <button type="submit" disabled={busy || !email.trim() || !phone.trim()}>
            {busy ? 'Sending…' : 'Send code'}
          </button>
        </form>
      ) : (
        <form className="verify__form" onSubmit={verify}>
          {demoCode && (
            <p className="verify__demo">
              Demo code: <strong>{demoCode}</strong>
              <span> (a real store would text and email this)</span>
            </p>
          )}
          <label htmlFor={ids.code}>6-digit code</label>
          <input
            id={ids.code}
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            maxLength={6}
          />
          <button type="submit" disabled={busy || code.trim().length !== 6}>
            {busy ? 'Verifying…' : 'Verify'}
          </button>
          <button type="button" className="verify__back" onClick={() => setStep('details')}>
            Change email or number
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="outcome outcome--error">
          {messageFor(error).text}
        </p>
      )}
    </section>
  );
}
