import { computeSaleStatus, type SaleSnapshot, type SaleStatus } from '../domain/sale.js';
import type { InventoryStore } from '../ports/InventoryStore.js';
import type { OrderRepository } from '../ports/OrderRepository.js';

/** NONE: no purchase · PENDING: secured, being persisted · CONFIRMED: order stored. */
export type UserPurchaseStatus = 'NONE' | 'PENDING' | 'CONFIRMED';

interface Deps {
  store: InventoryStore;
  orders: OrderRepository;
  saleId: string;
}

export class SaleService {
  constructor(private readonly deps: Deps) {}

  async status(): Promise<SaleSnapshot & { status: SaleStatus }> {
    const snapshot = await this.deps.store.snapshot(this.deps.saleId);
    return { ...snapshot, status: computeSaleStatus(snapshot) };
  }

  async userPurchase(userId: string): Promise<{ userId: string; status: UserPurchaseStatus }> {
    const { store, orders, saleId } = this.deps;
    // Every persisted order is also a buyer in Redis, so non-buyers (the vast majority)
    // are answered from Redis alone and MongoDB is only asked about actual buyers.
    if (!(await store.hasSecured(saleId, userId))) return { userId, status: 'NONE' };
    return { userId, status: (await orders.find(saleId, userId)) ? 'CONFIRMED' : 'PENDING' };
  }
}
