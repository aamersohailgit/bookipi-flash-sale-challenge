import type { ErrorCode, OutcomeCode } from './messages';

export type SaleStatus = 'UPCOMING' | 'ACTIVE' | 'SOLD_OUT' | 'ENDED';
export type OrderStatus = 'NONE' | 'PENDING' | 'CONFIRMED';

export interface SaleView {
  saleId: string;
  status: SaleStatus;
  startsAt: string;
  endsAt: string;
  totalStock: number;
  stockLeft: number;
  serverTime: string;
}

/** A rider who completed (demo) OTP verification. */
export interface Rider {
  email: string;
  maskedPhone: string;
  pass: string;
}

type Failure = { error: ErrorCode };

export interface IdentityApi {
  requestCode(
    email: string,
    phone: string,
  ): Promise<{ maskedPhone: string; demoCode?: string } | Failure>;
  verifyCode(
    email: string,
    phone: string,
    code: string,
  ): Promise<{ pass: string; maskedPhone: string } | Failure>;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T | Failure> {
  try {
    const res = await fetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init.headers },
    });
    const body = (await res.json().catch(() => ({}))) as T & { error?: ErrorCode };
    if (!res.ok && !('result' in (body as object)))
      return { error: body.error ?? 'SERVICE_UNAVAILABLE' };
    return body;
  } catch {
    return { error: 'NETWORK_ERROR' };
  }
}

const bearer = (pass: string) => ({ Authorization: `Bearer ${pass}` });

export const api = {
  async getSale(): Promise<SaleView> {
    const res = await fetch('/api/sale', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`GET /api/sale failed with ${res.status}`);
    return (await res.json()) as SaleView;
  },

  requestCode: (email: string, phone: string) =>
    call<{ maskedPhone: string; demoCode?: string }>('/api/otp/request', {
      method: 'POST',
      body: JSON.stringify({ email, phone }),
    }),

  verifyCode: (email: string, phone: string, code: string) =>
    call<{ pass: string; maskedPhone: string }>('/api/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ email, phone, code }),
    }),

  /** Never throws: every outcome, including errors, is returned as a code the UI can show. */
  async purchase(pass: string): Promise<OutcomeCode> {
    const body = await call<{ result: OutcomeCode }>('/api/purchases', {
      method: 'POST',
      headers: bearer(pass),
    });
    return 'error' in body ? body.error : body.result;
  },

  async getMyPurchase(pass: string): Promise<{ status: OrderStatus }> {
    const body = await call<{ status: OrderStatus }>('/api/purchases/me', {
      headers: bearer(pass),
    });
    if ('error' in body) throw new Error(body.error);
    return body;
  },
};
