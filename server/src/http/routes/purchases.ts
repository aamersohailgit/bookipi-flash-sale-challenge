import { Router, type RequestHandler } from 'express';
import type { PurchaseResult } from '../../domain/sale.js';
import type { PurchaseService } from '../../services/PurchaseService.js';
import type { SaleService } from '../../services/SaleService.js';
import { requireRider, riderOf } from '../auth.js';

const STATUS_BY_RESULT: Record<PurchaseResult, number> = {
  SECURED: 201,
  ALREADY_PURCHASED: 409,
  SOLD_OUT: 410,
  NOT_STARTED: 403,
  ENDED: 403,
};

export function purchasesRouter(deps: {
  purchaseService: PurchaseService;
  saleService: SaleService;
  passSecret: string;
  rateLimit?: RequestHandler;
}): Router {
  const router = Router();
  const limit: RequestHandler[] = deps.rateLimit ? [deps.rateLimit] : [];
  const rider = requireRider(deps.passSecret);

  router.post('/', ...limit, rider, async (_req, res) => {
    const { email, phoneHash } = riderOf(res);
    const result = await deps.purchaseService.purchase(email, phoneHash);
    res.status(STATUS_BY_RESULT[result]).json({ result, userId: email });
  });

  router.get('/me', rider, async (_req, res) => {
    res
      .set('Cache-Control', 'no-store')
      .json(await deps.saleService.userPurchase(riderOf(res).email));
  });

  return router;
}
