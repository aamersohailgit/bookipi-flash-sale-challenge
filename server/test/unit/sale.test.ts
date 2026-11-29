import { describe, expect, it } from 'vitest';
import { computeSaleStatus, type SaleSnapshot } from '../../src/domain/sale.js';

const startsAt = new Date('2026-12-01T10:00:00.000Z');
const endsAt = new Date('2026-12-01T11:00:00.000Z');

function snapshot(serverTime: Date, stockLeft = 10): SaleSnapshot {
  return { saleId: 's1', startsAt, endsAt, totalStock: 10, stockLeft, serverTime };
}

describe('computeSaleStatus', () => {
  it('is UPCOMING before the start time', () => {
    expect(computeSaleStatus(snapshot(new Date(startsAt.getTime() - 1)))).toBe('UPCOMING');
  });

  it('is ACTIVE exactly at the start time', () => {
    expect(computeSaleStatus(snapshot(startsAt))).toBe('ACTIVE');
  });

  it('is ENDED exactly at the end time', () => {
    expect(computeSaleStatus(snapshot(endsAt))).toBe('ENDED');
  });

  it('is SOLD_OUT when active with no stock left', () => {
    expect(computeSaleStatus(snapshot(new Date(startsAt.getTime() + 1000), 0))).toBe('SOLD_OUT');
  });

  it('reports ENDED over SOLD_OUT once the window has closed', () => {
    expect(computeSaleStatus(snapshot(new Date(endsAt.getTime() + 1000), 0))).toBe('ENDED');
  });
});
