import type { Redis } from 'ioredis';
import type { PurchaseResult, SaleSnapshot } from '../../domain/sale.js';
import {
  SaleNotInitializedError,
  type ClaimResult,
  type InventoryStore,
  type ReleaseResult,
  type SaleInventoryState,
} from '../../ports/InventoryStore.js';
import { LuaScript } from './LuaScript.js';
import {
  CLAIM_SCRIPT,
  FORCE_RESET_SCRIPT,
  INIT_SCRIPT,
  PURCHASE_SCRIPT,
  RELEASE_SCRIPT,
  SNAPSHOT_SCRIPT,
} from './scripts.js';

const scripts = {
  init: new LuaScript(INIT_SCRIPT),
  forceReset: new LuaScript(FORCE_RESET_SCRIPT),
  purchase: new LuaScript(PURCHASE_SCRIPT),
  release: new LuaScript(RELEASE_SCRIPT),
  claim: new LuaScript(CLAIM_SCRIPT),
  snapshot: new LuaScript(SNAPSHOT_SCRIPT),
};

export function keysFor(saleId: string) {
  const prefix = `sale:{${saleId}}`;
  return {
    meta: `${prefix}:meta`,
    stock: `${prefix}:stock`,
    buyers: `${prefix}:buyers`,
    claimed: `${prefix}:claimed`,
    phones: `${prefix}:phones`,
    buyerPhones: `${prefix}:buyerPhones`,
    published: `${prefix}:published`,
  };
}

function seedArgs(s: SaleInventoryState): Array<string | number> {
  return [
    s.startsAt.getTime(),
    s.endsAt.getTime(),
    s.totalStock,
    s.stockLeft,
    ...s.buyers.flatMap((b) => [b.userId, b.phoneHash]),
  ];
}

export class RedisInventoryStore implements InventoryStore {
  constructor(private readonly redis: Redis) {}

  async initSale(state: SaleInventoryState): Promise<'INITIALIZED' | 'ALREADY_INITIALIZED'> {
    const k = keysFor(state.saleId);
    const result = await scripts.init.run(
      this.redis,
      [k.meta, k.stock, k.buyers, k.claimed, k.phones, k.buyerPhones],
      seedArgs(state),
    );
    return result as 'INITIALIZED' | 'ALREADY_INITIALIZED';
  }

  async forceReset(state: SaleInventoryState): Promise<void> {
    const k = keysFor(state.saleId);
    await scripts.forceReset.run(
      this.redis,
      [k.meta, k.stock, k.buyers, k.claimed, k.phones, k.buyerPhones, k.published],
      seedArgs(state),
    );
  }

  async tryPurchase(saleId: string, userId: string, phoneHash: string): Promise<PurchaseResult> {
    const k = keysFor(saleId);
    const result = await scripts.purchase.run(
      this.redis,
      [k.meta, k.stock, k.buyers, k.phones, k.buyerPhones],
      [userId, phoneHash],
    );
    if (result === 'NOT_INITIALIZED') throw new SaleNotInitializedError(saleId);
    return result as PurchaseResult;
  }

  async release(saleId: string, userId: string): Promise<ReleaseResult> {
    const k = keysFor(saleId);
    return (await scripts.release.run(
      this.redis,
      [k.stock, k.buyers, k.claimed, k.phones, k.buyerPhones],
      [userId],
    )) as ReleaseResult;
  }

  async claim(saleId: string, userId: string): Promise<ClaimResult> {
    const k = keysFor(saleId);
    return (await scripts.claim.run(this.redis, [k.buyers, k.claimed], [userId])) as ClaimResult;
  }

  async markPublished(saleId: string, userId: string): Promise<void> {
    await this.redis.sadd(keysFor(saleId).published, userId);
  }

  async hasSecured(saleId: string, userId: string): Promise<boolean> {
    return (await this.redis.hexists(keysFor(saleId).buyers, userId)) === 1;
  }

  async snapshot(saleId: string): Promise<SaleSnapshot> {
    const k = keysFor(saleId);
    const raw = (await scripts.snapshot.run(this.redis, [k.meta, k.stock], [])) as string[] | null;
    if (!raw) throw new SaleNotInitializedError(saleId);
    const [startsAt, endsAt, totalStock, stockLeft, now] = raw.map(Number) as [
      number,
      number,
      number,
      number,
      number,
    ];
    return {
      saleId,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      totalStock,
      stockLeft: Math.max(0, stockLeft),
      serverTime: new Date(now),
    };
  }

  /** Buyers are bounded by stock, so reading the whole hash is cheap. */
  async unclaimedBuyersOlderThan(saleId: string, ageMs: number): Promise<string[]> {
    const k = keysFor(saleId);
    const [buyers, claimed, published, [seconds, micros]] = await Promise.all([
      this.redis.hgetall(k.buyers),
      this.redis.smembers(k.claimed),
      this.redis.smembers(k.published),
      this.redis.time(),
    ]);
    const now = Number(seconds) * 1000 + Math.floor(Number(micros) / 1000);
    const accountedFor = new Set([...claimed, ...published]);
    return Object.entries(buyers)
      .filter(([userId, securedAt]) => !accountedFor.has(userId) && now - Number(securedAt) > ageMs)
      .map(([userId]) => userId);
  }

  async ping(): Promise<void> {
    await this.redis.ping();
  }
}
