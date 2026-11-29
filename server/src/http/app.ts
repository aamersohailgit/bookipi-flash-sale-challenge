import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { OtpService } from '../services/OtpService.js';
import type { PurchaseService } from '../services/PurchaseService.js';
import type { SaleService } from '../services/SaleService.js';
import { createErrorHandler, notFound } from './errorHandler.js';
import { healthRouter } from './routes/health.js';
import { otpRouter } from './routes/otp.js';
import { purchasesRouter } from './routes/purchases.js';
import { saleRouter } from './routes/sale.js';

export interface AppDeps {
  saleService: SaleService;
  purchaseService: PurchaseService;
  otpService: OtpService;
  /** Verifies rider passes on the purchase path. */
  passSecret: string;
  health: () => Promise<void>;
  rateLimit?: RequestHandler;
  logger: Logger;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.set('trust proxy', 1); // one hop: Nginx locally, ALB on AWS → real client IP
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    pinoHttp({
      logger: deps.logger,
      autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
    }),
  );
  app.use(express.json({ limit: '1kb' }));

  app.use('/health', healthRouter(deps.health));
  app.use('/api/sale', saleRouter(deps.saleService));
  app.use('/api/otp', otpRouter(deps.otpService, deps.rateLimit));
  app.use('/api/purchases', purchasesRouter(deps));

  app.use(notFound);
  app.use(createErrorHandler(deps.logger));
  return app;
}
