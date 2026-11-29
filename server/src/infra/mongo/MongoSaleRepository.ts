import type { SaleConfig, SaleRepository } from '../../ports/SaleRepository.js';
import { SaleModel } from './models.js';

const projection = { _id: 0, saleId: 1, startsAt: 1, endsAt: 1, totalStock: 1 } as const;

export class MongoSaleRepository implements SaleRepository {
  async upsertIfAbsent(sale: SaleConfig): Promise<SaleConfig> {
    const doc = await SaleModel.findOneAndUpdate(
      { saleId: sale.saleId },
      { $setOnInsert: sale },
      { upsert: true, returnDocument: 'after' },
    )
      .select(projection)
      .lean<SaleConfig>()
      .exec();
    if (!doc) throw new Error(`Failed to upsert sale "${sale.saleId}"`);
    return doc;
  }

  async replace(sale: SaleConfig): Promise<void> {
    await SaleModel.replaceOne({ saleId: sale.saleId }, sale, { upsert: true }).exec();
  }

  async get(saleId: string): Promise<SaleConfig | null> {
    return SaleModel.findOne({ saleId }, projection).lean<SaleConfig>().exec();
  }
}
