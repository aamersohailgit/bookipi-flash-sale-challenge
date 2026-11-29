/** Outcome of a single purchase attempt, decided atomically by the inventory gate. */
export type PurchaseResult = 'SECURED' | 'ALREADY_PURCHASED' | 'SOLD_OUT' | 'NOT_STARTED' | 'ENDED';

export type SaleStatus = 'UPCOMING' | 'ACTIVE' | 'SOLD_OUT' | 'ENDED';

export interface SaleSnapshot {
  saleId: string;
  startsAt: Date;
  endsAt: Date;
  totalStock: number;
  stockLeft: number;
  /** Clock of the inventory store, so every API replica agrees on "now". */
  serverTime: Date;
}

/** Sale window is half-open: [startsAt, endsAt). */
export function computeSaleStatus(s: SaleSnapshot): SaleStatus {
  const now = s.serverTime.getTime();
  if (now < s.startsAt.getTime()) return 'UPCOMING';
  if (now >= s.endsAt.getTime()) return 'ENDED';
  return s.stockLeft > 0 ? 'ACTIVE' : 'SOLD_OUT';
}
