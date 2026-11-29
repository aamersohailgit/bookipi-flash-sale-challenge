export interface Order {
  saleId: string;
  userId: string;
  phoneHash: string;
  securedAt: Date;
  createdAt: Date;
}

export interface OrderRepository {
  /** Safe to call repeatedly for the same buyer (at-least-once delivery). */
  insertIdempotent(order: Omit<Order, 'createdAt'>): Promise<'INSERTED' | 'DUPLICATE'>;
  find(saleId: string, userId: string): Promise<Order | null>;
  count(saleId: string): Promise<number>;
  listBuyers(saleId: string): Promise<Array<{ userId: string; phoneHash: string }>>;
  deleteAll(saleId: string): Promise<void>;
}
