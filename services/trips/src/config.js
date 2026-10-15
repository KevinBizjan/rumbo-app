import { z } from 'zod';

export const esquemaConfig = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive(),
    CORS_ORIGENES: z.string().transform((lista) => lista.split(',').map((origen) => origen.trim())).pipe(z.array(z.url()).min(1)),
    INTERNAL_API_KEY: z.string().min(16),
    JWT_SECRET: z.string().min(32),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_DATABASE_URL: z.url(),
    UBICACIONES_URL: z.url(),
    UBICACIONES_TIMEOUT_MS: z.coerce.number().int().positive(),
    COBRO_DEMORA_MS: z.coerce.number().int().min(0),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    timeoutApagadoMs: variables.SHUTDOWN_TIMEOUT_MS,
    origenesCors: variables.CORS_ORIGENES,
    claveInterna: variables.INTERNAL_API_KEY,
    secretoJwt: variables.JWT_SECRET,
    puerto: variables.TRIPS_PORT,
    urlBase: variables.TRIPS_DATABASE_URL,
    urlUbicaciones: variables.UBICACIONES_URL,
    timeoutUbicacionesMs: variables.UBICACIONES_TIMEOUT_MS,
    cobroDemoraMs: variables.COBRO_DEMORA_MS,
  }));
