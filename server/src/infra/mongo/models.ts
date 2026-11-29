import { Schema, model } from 'mongoose';
import type { Order } from '../../ports/OrderRepository.js';
import type { SaleConfig } from '../../ports/SaleRepository.js';

const saleSchema = new Schema<SaleConfig>(
  {
    saleId: { type: String, required: true, unique: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    totalStock: { type: Number, required: true, min: 1 },
  },
  { versionKey: false },
);

const orderSchema = new Schema<Order>(
  {
    saleId: { type: String, required: true },
    userId: { type: String, required: true },
    phoneHash: { type: String, required: true },
    securedAt: { type: Date, required: true },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false } },
);

// Last line of defence for "one item per user": the database itself rejects a second order.
orderSchema.index({ saleId: 1, userId: 1 }, { unique: true });
// One per phone as well. Partial so older documents without a phone don't collide.
orderSchema.index(
  { saleId: 1, phoneHash: 1 },
  { unique: true, partialFilterExpression: { phoneHash: { $type: 'string' } } },
);

export const SaleModel = model<SaleConfig>('Sale', saleSchema);
export const OrderModel = model<Order>('Order', orderSchema);
