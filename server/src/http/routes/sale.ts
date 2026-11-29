import { Router } from 'express';
import type { SaleService } from '../../services/SaleService.js';

export function saleRouter(saleService: SaleService): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const s = await saleService.status();
    res.set('Cache-Control', 'no-store').json({
      saleId: s.saleId,
      status: s.status,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      totalStock: s.totalStock,
      stockLeft: s.stockLeft,
      serverTime: s.serverTime.toISOString(),
    });
  });

  return router;
}
