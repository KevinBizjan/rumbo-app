import { z } from 'zod';

export const esquemaConfig = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive(),
    CORS_ORIGENES: z.string().transform((lista) => lista.split(',').map((origen) => origen.trim())).pipe(z.array(z.url()).min(1)),
    INTERNAL_API_KEY: z.string().min(16),
    LOCATION_PORT: z.coerce.number().int().min(1).max(65535),
    LOCATION_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    timeoutApagadoMs: variables.SHUTDOWN_TIMEOUT_MS,
    origenesCors: variables.CORS_ORIGENES,
    claveInterna: variables.INTERNAL_API_KEY,
    puerto: variables.LOCATION_PORT,
    urlBase: variables.LOCATION_DATABASE_URL,
  }));
