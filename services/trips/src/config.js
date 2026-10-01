import { z } from 'zod';

export const esquemaConfig = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive(),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    timeoutApagadoMs: variables.SHUTDOWN_TIMEOUT_MS,
    puerto: variables.TRIPS_PORT,
    urlBase: variables.TRIPS_DATABASE_URL,
  }));
