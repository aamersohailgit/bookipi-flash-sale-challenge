import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const configSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),
    MONGO_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    SQS_ENDPOINT: z.url().optional(),
    SQS_QUEUE_URL: z.url(),
    SQS_DLQ_URL: z.url().optional(),
    AWS_REGION: z.string().default('us-east-1'),
    SALE_ID: z.string().min(1).default('flash-sale-1'),
    SALE_START: z.coerce.date(),
    SALE_END: z.coerce.date(),
    SALE_STOCK: z.coerce.number().int().positive().default(100),
    RATE_LIMIT_ENABLED: booleanFromString,
    RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(30),
    RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
    RECONCILE_GRACE_MS: z.coerce.number().int().positive().default(120_000),
    /** Signs rider passes and keys phone hashes. Must be secret and stable across replicas. */
    TOKEN_SECRET: z.string().min(16),
    /** Demo: OTP codes are returned to the client instead of sent by SMS/email. */
    OTP_DEMO_MODE: booleanFromString,
    DEFAULT_COUNTRY_CODE: z
      .string()
      .regex(/^\d{1,3}$/)
      .default('91'),
    PASS_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  })
  .refine((c) => c.SALE_END > c.SALE_START, {
    path: ['SALE_END'],
    message: 'SALE_END must be after SALE_START',
  });

export type Config = z.infer<typeof configSchema>;

/** Validates environment variables once at startup; fails fast with a readable message. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid configuration — ${issues}`);
  }
  return result.data;
}
