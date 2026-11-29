import type { Order, OrderRepository } from '../../ports/OrderRepository.js';
import { OrderModel } from './models.js';

const DUPLICATE_KEY = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'code' in error && error.code === DUPLICATE_KEY
  );
}

export class MongoOrderRepository implements OrderRepository {
  async insertIdempotent(order: Omit<Order, 'createdAt'>): Promise<'INSERTED' | 'DUPLICATE'> {
    try {
      await OrderModel.create(order);
      return 'INSERTED';
    } catch (error) {
      if (isDuplicateKeyError(error)) return 'DUPLICATE';
      throw error;
    }
  }

  async find(saleId: string, userId: string): Promise<Order | null> {
    return OrderModel.findOne({ saleId, userId }, { _id: 0 }).lean<Order>().exec();
  }

  async count(saleId: string): Promise<number> {
    return OrderModel.countDocuments({ saleId }).exec();
  }

  async listBuyers(saleId: string): Promise<Array<{ userId: string; phoneHash: string }>> {
    return OrderModel.find({ saleId }, { _id: 0, userId: 1, phoneHash: 1 })
      .lean<Array<{ userId: string; phoneHash: string }>>()
      .exec();
  }

  async deleteAll(saleId: string): Promise<void> {
    await OrderModel.deleteMany({ saleId }).exec();
  }
}
