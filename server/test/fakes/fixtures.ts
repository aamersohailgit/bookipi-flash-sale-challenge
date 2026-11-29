import { pino } from 'pino';
import { InMemoryInventoryStore } from './InMemoryInventoryStore.js';
import { InMemoryOrderQueue } from './InMemoryOrderQueue.js';
import { InMemoryOrderRepository } from './InMemoryOrderRepository.js';

export const SALE_ID = 'sale-1';
export const silentLogger = pino({ level: 'silent' });

/** Fresh in-memory world with an ACTIVE sale of `stock` units. */
export async function createWorld(stock = 5) {
  const store = new InMemoryInventoryStore();
  const queue = new InMemoryOrderQueue();
  const orders = new InMemoryOrderRepository();
  await store.forceReset({
    saleId: SALE_ID,
    startsAt: new Date(store.now - 60_000),
    endsAt: new Date(store.now + 60_000),
    totalStock: stock,
    stockLeft: stock,
    buyers: [],
  });
  return { store, queue, orders, logger: silentLogger, saleId: SALE_ID };
}
