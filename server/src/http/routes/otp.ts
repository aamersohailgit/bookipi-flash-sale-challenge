import { Router, type RequestHandler } from 'express';
import type { OtpService } from '../../services/OtpService.js';

interface OtpBody {
  email?: unknown;
  phone?: unknown;
  code?: unknown;
}

export function otpRouter(otpService: OtpService, rateLimit?: RequestHandler): Router {
  const router = Router();
  const limit: RequestHandler[] = rateLimit ? [rateLimit] : [];

  router.post('/request', ...limit, async (req, res) => {
    const { email, phone } = (req.body ?? {}) as OtpBody;
    res.json(await otpService.request(email, phone));
  });

  router.post('/verify', ...limit, async (req, res) => {
    const { email, phone, code } = (req.body ?? {}) as OtpBody;
    res.json(await otpService.verify(email, phone, code));
  });

  return router;
}
