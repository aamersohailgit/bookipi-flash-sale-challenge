import { describe, expect, it } from 'vitest';
import { checkSaleIntegrity, type IntegrityInput } from '../../src/scripts/integrity.js';

const healthy: IntegrityInput = {
  totalStock: 100,
  stockLeft: 0,
  orders: 100,
  distinctBuyers: 100,
  distinctPhones: 100,
  redisBuyers: 100,
  queueDepth: 0,
  dlqDepth: 0,
};

const failed = (input: IntegrityInput) =>
  checkSaleIntegrity(input)
    .filter((c) => !c.ok)
    .map((c) => c.name);

describe('checkSaleIntegrity', () => {
  it('passes every check for a clean sell-out', () => {
    expect(failed(healthy)).toEqual([]);
  });

  it('flags an oversell', () => {
    expect(failed({ ...healthy, orders: 101, distinctBuyers: 101, redisBuyers: 101 })).toContain(
      'no oversell',
    );
  });

  it('flags a user with two orders', () => {
    expect(failed({ ...healthy, distinctBuyers: 99 })).toContain('one order per user');
  });

  it('flags two orders sharing a phone', () => {
    expect(failed({ ...healthy, distinctPhones: 99 })).toEqual(['one order per phone']);
  });

  it('flags units that vanished (stock + orders ≠ total)', () => {
    expect(failed({ ...healthy, orders: 98, distinctBuyers: 98, redisBuyers: 98 })).toContain(
      'stock conserved',
    );
  });

  it('flags secured buyers that were never persisted', () => {
    expect(failed({ ...healthy, redisBuyers: 101 })).toContain('every secured unit persisted');
  });

  it('flags undrained or dead-lettered messages', () => {
    expect(failed({ ...healthy, queueDepth: 3, dlqDepth: 1 })).toEqual([
      'queue drained',
      'dead-letter queue empty',
    ]);
  });
});
