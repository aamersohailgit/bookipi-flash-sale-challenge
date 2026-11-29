import { promisify } from 'node:util';
import { bootstrap } from './bootstrap.js';
import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { createPurchaseRateLimit } from './http/rateLimit.js';
import { DemoOtpSender } from './infra/otp/DemoOtpSender.js';
import { RedisOtpCodeStore } from './infra/redis/RedisOtpCodeStore.js';
import { createLogger } from './logger.js';
import { OtpService } from './services/OtpService.js';
import { PurchaseService } from './services/PurchaseService.js';
import { SaleService } from './services/SaleService.js';
import { onShutdownSignal } from './shutdown.js';

const logger = createLogger('api');
const config = loadConfig();
const c = await bootstrap(config, logger);
const deps = { store: c.store, queue: c.queue, orders: c.orders, saleId: config.SALE_ID, logger };

const app = createApp({
  saleService: new SaleService(deps),
  purchaseService: new PurchaseService(deps),
  otpService: new OtpService({
    codes: new RedisOtpCodeStore(c.redis),
    sender: new DemoOtpSender(logger), // production: SNS (SMS) + SES (email) sender
    secret: config.TOKEN_SECRET,
    demoMode: config.OTP_DEMO_MODE,
    defaultCountryCode: config.DEFAULT_COUNTRY_CODE,
    codeTtlSeconds: 300,
    passTtlMs: config.PASS_TTL_MINUTES * 60_000,
  }),
  passSecret: config.TOKEN_SECRET,
  health: c.health,
  logger,
  ...(config.RATE_LIMIT_ENABLED && {
    rateLimit: createPurchaseRateLimit({ perMin: config.RATE_LIMIT_PER_MIN, redis: c.redis }),
  }),
});

// Larger accept backlog than Node's default (511) so a burst of new connections isn't dropped.
const server = app.listen({ port: config.PORT, backlog: 4096 }, () =>
  logger.info({ port: config.PORT }, 'API listening'),
);
server.keepAliveTimeout = 65_000; // longer than typical LB idle timeouts (ALB: 60s)

onShutdownSignal(logger, async () => {
  await promisify(server.close.bind(server))();
  await c.shutdown();
});
