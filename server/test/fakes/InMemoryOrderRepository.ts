import type { Order, OrderRepository } from '../../src/ports/OrderRepository.js';

export class InMemoryOrderRepository implements OrderRepository {
  readonly orders = new Map<string, Order>();
  failNext: Error | null = null;

  async insertIdempotent(order: Omit<Order, 'createdAt'>): Promise<'INSERTED' | 'DUPLICATE'> {
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      throw error;
    }
    const key = `${order.saleId}:${order.userId}`;
    const phoneTaken = [...this.orders.values()].some(
      (o) => o.saleId === order.saleId && o.phoneHash === order.phoneHash,
    );
    if (this.orders.has(key) || phoneTaken) return 'DUPLICATE';
    this.orders.set(key, { ...order, createdAt: new Date() });
    return 'INSERTED';
  }

  async find(saleId: string, userId: string): Promise<Order | null> {
    return this.orders.get(`${saleId}:${userId}`) ?? null;
  }

  async count(saleId: string): Promise<number> {
    return [...this.orders.values()].filter((o) => o.saleId === saleId).length;
  }

  async listBuyers(saleId: string): Promise<Array<{ userId: string; phoneHash: string }>> {
    return [...this.orders.values()]
      .filter((o) => o.saleId === saleId)
      .map(({ userId, phoneHash }) => ({ userId, phoneHash }));
  }

  async deleteAll(saleId: string): Promise<void> {
    for (const [key, o] of this.orders) if (o.saleId === saleId) this.orders.delete(key);
  }
}
