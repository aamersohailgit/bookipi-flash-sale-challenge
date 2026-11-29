import type { PurchaseResult, SaleSnapshot } from '../../src/domain/sale.js';
import {
  SaleNotInitializedError,
  type ClaimResult,
  type InventoryStore,
  type ReleaseResult,
  type SaleInventoryState,
} from '../../src/ports/InventoryStore.js';

interface SaleState {
  startsAt: number;
  endsAt: number;
  totalStock: number;
  stock: number;
  buyers: Map<string, number>;
  claimed: Set<string>;
  published: Set<string>;
  /** phoneHash -> userId */
  phones: Map<string, string>;
}

/** Single-threaded mirror of the Redis Lua semantics, with a controllable clock. */
export class InMemoryInventoryStore implements InventoryStore {
  private readonly sales = new Map<string, SaleState>();
  now = Date.now();
  failNext: Error | null = null;

  async initSale(s: SaleInventoryState): Promise<'INITIALIZED' | 'ALREADY_INITIALIZED'> {
    if (this.sales.has(s.saleId)) return 'ALREADY_INITIALIZED';
    await this.forceReset(s);
    return 'INITIALIZED';
  }

  async forceReset(s: SaleInventoryState): Promise<void> {
    this.sales.set(s.saleId, {
      startsAt: s.startsAt.getTime(),
      endsAt: s.endsAt.getTime(),
      totalStock: s.totalStock,
      stock: s.stockLeft,
      buyers: new Map(s.buyers.map((b) => [b.userId, this.now])),
      claimed: new Set(s.buyers.map((b) => b.userId)),
      published: new Set(),
      phones: new Map(s.buyers.map((b) => [b.phoneHash, b.userId])),
    });
  }

  async tryPurchase(saleId: string, userId: string, phoneHash: string): Promise<PurchaseResult> {
    const s = this.get(saleId);
    if (this.now < s.startsAt) return 'NOT_STARTED';
    if (this.now >= s.endsAt) return 'ENDED';
    if (s.buyers.has(userId) || s.phones.has(phoneHash)) return 'ALREADY_PURCHASED';
    if (s.stock <= 0) return 'SOLD_OUT';
    s.stock -= 1;
    s.buyers.set(userId, this.now);
    s.phones.set(phoneHash, userId);
    return 'SECURED';
  }

  async release(saleId: string, userId: string): Promise<ReleaseResult> {
    const s = this.get(saleId);
    if (s.claimed.has(userId)) return 'CLAIMED';
    if (!s.buyers.delete(userId)) return 'NOT_A_BUYER';
    for (const [phone, owner] of s.phones) if (owner === userId) s.phones.delete(phone);
    s.stock += 1;
    return 'RELEASED';
  }

  async claim(saleId: string, userId: string): Promise<ClaimResult> {
    const s = this.get(saleId);
    if (!s.buyers.has(userId)) return 'NOT_A_BUYER';
    s.claimed.add(userId);
    return 'CLAIMED';
  }

  async markPublished(saleId: string, userId: string): Promise<void> {
    this.get(saleId).published.add(userId);
  }

  async hasSecured(saleId: string, userId: string): Promise<boolean> {
    return this.get(saleId).buyers.has(userId);
  }

  async snapshot(saleId: string): Promise<SaleSnapshot> {
    const s = this.get(saleId);
    return {
      saleId,
      startsAt: new Date(s.startsAt),
      endsAt: new Date(s.endsAt),
      totalStock: s.totalStock,
      stockLeft: s.stock,
      serverTime: new Date(this.now),
    };
  }

  async unclaimedBuyersOlderThan(saleId: string, ageMs: number): Promise<string[]> {
    const s = this.get(saleId);
    return [...s.buyers]
      .filter(
        ([userId, at]) =>
          !s.claimed.has(userId) && !s.published.has(userId) && this.now - at > ageMs,
      )
      .map(([userId]) => userId);
  }

  async ping(): Promise<void> {
    this.throwIfFailing();
  }

  private get(saleId: string): SaleState {
    this.throwIfFailing();
    const s = this.sales.get(saleId);
    if (!s) throw new SaleNotInitializedError(saleId);
    return s;
  }

  private throwIfFailing(): void {
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      throw error;
    }
  }
}
