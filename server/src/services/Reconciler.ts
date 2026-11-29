import type { Logger } from 'pino';
import type { InventoryStore } from '../ports/InventoryStore.js';
import type { OrderRepository } from '../ports/OrderRepository.js';

interface Deps {
  store: InventoryStore;
  orders: OrderRepository;
  saleId: string;
  graceMs: number;
  logger: Logger;
}

/**
 * Returns units held by buyers whose order never reached the queue (e.g. an API replica
 * crashed between the gate and the publish). Safe to run concurrently: `release` is atomic
 * and refuses buyers the worker has already claimed.
 */
export class Reconciler {
  constructor(private readonly deps: Deps) {}

  async run(): Promise<{ released: string[] }> {
    const { store, orders, saleId, graceMs, logger } = this.deps;
    const released: string[] = [];

    for (const userId of await store.unclaimedBuyersOlderThan(saleId, graceMs)) {
      if (await orders.find(saleId, userId)) continue;
      if ((await store.release(saleId, userId)) === 'RELEASED') released.push(userId);
    }

    if (released.length > 0) logger.warn({ released }, 'reconciler released orphaned units');
    return { released };
  }
}
