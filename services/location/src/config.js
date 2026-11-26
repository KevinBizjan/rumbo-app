import { z } from 'zod';

export const esquemaConfig = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive(),
    PROXIES_CONFIABLES: z.coerce.number().int().min(0).max(5).default(0),
    CORS_ORIGENES: z.string().transform((lista) => lista.split(',').map((origen) => origen.trim())).pipe(z.array(z.url()).min(1)),
    INTERNAL_API_KEY: z.string().min(16),
    JWT_SECRET: z.string().min(32),
    LOCATION_PORT: z.coerce.number().int().min(1).max(65535),
    LOCATION_DATABASE_URL: z.url(),
    UBICACIONES_MODO: z.enum(['ingenuo', 'optimizado', 'memoria']),
    UBICACION_TTL_S: z.coerce.number().int().positive(),
    GRILLA_CELDA_M: z.coerce.number().int().positive(),
    HISTORIAL_FLUSH_MS: z.coerce.number().int().positive(),
    HISTORIAL_MIN_INTERVALO_S: z.coerce.number().int().positive(),
    HISTORIAL_RETENCION_DIAS: z.coerce.number().int().positive(),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    timeoutApagadoMs: variables.SHUTDOWN_TIMEOUT_MS,
    origenesCors: variables.CORS_ORIGENES,
    proxiesConfiables: variables.PROXIES_CONFIABLES,
    claveInterna: variables.INTERNAL_API_KEY,
    secretoJwt: variables.JWT_SECRET,
    puerto: variables.LOCATION_PORT,
    urlBase: variables.LOCATION_DATABASE_URL,
    modoUbicaciones: variables.UBICACIONES_MODO,
    ttlUbicacionS: variables.UBICACION_TTL_S,
    celdaM: variables.GRILLA_CELDA_M,
    historialFlushMs: variables.HISTORIAL_FLUSH_MS,
    historialMinIntervaloS: variables.HISTORIAL_MIN_INTERVALO_S,
    historialRetencionDias: variables.HISTORIAL_RETENCION_DIAS,
  }));
