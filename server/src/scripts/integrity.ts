export interface IntegrityInput {
  totalStock: number;
  stockLeft: number;
  /** Orders persisted in MongoDB. */
  orders: number;
  distinctBuyers: number;
  distinctPhones: number;
  /** Buyers recorded by the Redis gate. */
  redisBuyers: number;
  queueDepth: number;
  dlqDepth: number;
}

export interface IntegrityCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/** Invariants that must hold after any sale, however much load it took. */
export function checkSaleIntegrity(i: IntegrityInput): IntegrityCheck[] {
  return [
    {
      name: 'no oversell',
      ok: i.orders <= i.totalStock,
      detail: `${i.orders} orders ≤ ${i.totalStock} stock`,
    },
    {
      name: 'one order per user',
      ok: i.distinctBuyers === i.orders,
      detail: `${i.distinctBuyers} distinct buyers = ${i.orders} orders`,
    },
    {
      name: 'one order per phone',
      ok: i.distinctPhones === i.orders,
      detail: `${i.distinctPhones} distinct phones = ${i.orders} orders`,
    },
    {
      name: 'stock conserved',
      ok: i.orders + i.stockLeft === i.totalStock,
      detail: `${i.orders} orders + ${i.stockLeft} left = ${i.totalStock} total`,
    },
    {
      name: 'every secured unit persisted',
      ok: i.redisBuyers === i.orders,
      detail: `${i.redisBuyers} secured in Redis = ${i.orders} orders in MongoDB`,
    },
    { name: 'queue drained', ok: i.queueDepth === 0, detail: `${i.queueDepth} messages left` },
    {
      name: 'dead-letter queue empty',
      ok: i.dlqDepth === 0,
      detail: `${i.dlqDepth} dead-lettered messages`,
    },
  ];
}
