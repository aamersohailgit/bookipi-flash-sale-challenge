import type { PurchaseResult, SaleSnapshot } from '../domain/sale.js';

export interface SaleInventoryState {
  saleId: string;
  startsAt: Date;
  endsAt: Date;
  totalStock: number;
  stockLeft: number;
  /** Buyers already persisted in the database (marked as claimed). */
  buyers: Buyer[];
}

/** A rider is identified by email (userId) and by a keyed hash of their phone number. */
export interface Buyer {
  userId: string;
  phoneHash: string;
}

export type ReleaseResult = 'RELEASED' | 'CLAIMED' | 'NOT_A_BUYER';
export type ClaimResult = 'CLAIMED' | 'NOT_A_BUYER';

/**
 * The single point of contention for the sale. Every operation is atomic.
 *
 * `claim` (worker, before persisting) and `release` (API compensation / reconciler)
 * are mutually exclusive per buyer, so a unit can never be both given back and persisted.
 */
export interface InventoryStore {
  initSale(state: SaleInventoryState): Promise<'INITIALIZED' | 'ALREADY_INITIALIZED'>;
  /** Overwrites any existing state. For reset scripts and tests only. */
  forceReset(state: SaleInventoryState): Promise<void>;
  /** One per rider: rejects if either the email or the phone has already bought. */
  tryPurchase(saleId: string, userId: string, phoneHash: string): Promise<PurchaseResult>;
  release(saleId: string, userId: string): Promise<ReleaseResult>;
  claim(saleId: string, userId: string): Promise<ClaimResult>;
  /** Records that the buyer's order reached the queue, so the reconciler leaves it alone. */
  markPublished(saleId: string, userId: string): Promise<void>;
  hasSecured(saleId: string, userId: string): Promise<boolean>;
  snapshot(saleId: string): Promise<SaleSnapshot>;
  /** Buyers older than `ageMs` whose order was neither published nor claimed (orphans). */
  unclaimedBuyersOlderThan(saleId: string, ageMs: number): Promise<string[]>;
  ping(): Promise<void>;
}

export class SaleNotInitializedError extends Error {
  constructor(saleId: string) {
    super(`Sale "${saleId}" is not initialized in the inventory store`);
    this.name = 'SaleNotInitializedError';
  }
}
