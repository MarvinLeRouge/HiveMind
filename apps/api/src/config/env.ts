import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid URL'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  VERIFICATION_TOKEN_EXPIRES_IN: z.string().default('24h'),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z
    .enum(['development', 'production', 'test', 'e2e'])
    .default('development'),
  CORS_ORIGIN: z.string().url('CORS_ORIGIN must be a valid URL'),
  SEED_ADMIN_USERNAME: z.string().min(1).optional(),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.preprocess((v) => v === 'true', z.boolean()).default(false),
  SMTP_IGNORE_TLS: z
    .preprocess((v) => v === 'true', z.boolean())
    .default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  FRONTEND_BASE_URL: z.string().url().optional(),
  // Reverse geocoding of puzzle positions with the public Nominatim service
  GEOCODING_ENABLED: z
    .preprocess((v) => v === 'true', z.boolean())
    .default(false),
  // Nominatim usage policy: an identifying User-Agent is mandatory
  GEOCODING_USER_AGENT: z
    .string()
    .min(1)
    .default('HiveMind (+https://github.com/MarvinLeRouge/HiveMind)'),
});

/**
 * Validates all required environment variables at startup.
 * Exits the process with a clear error message if any variable is missing or invalid.
 */
function validateEnv(): z.infer<typeof envSchema> {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    console.error('❌  Invalid environment variables:');
    for (const issue of result.error.issues) {
      console.error(`   ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }

  return result.data;
}

/** Validated and typed environment configuration. Process exits on startup if any variable is invalid. */
export const env = validateEnv();
