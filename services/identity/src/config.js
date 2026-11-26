import { z } from 'zod';

const entero = z.coerce.number().int();

export const esquemaConfig = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    SHUTDOWN_TIMEOUT_MS: entero.positive(),
    PROXIES_CONFIABLES: entero.min(0).max(5).default(0),
    CORS_ORIGENES: z.string().transform((lista) => lista.split(',').map((origen) => origen.trim())).pipe(z.array(z.url()).min(1)),
    INTERNAL_API_KEY: z.string().min(16),
    JWT_SECRET: z.string().min(32),
    IDENTITY_PORT: entero.min(1).max(65535),
    IDENTITY_DATABASE_URL: z.url(),
    JWT_EXPIRA_MIN: entero.positive(),
    ARGON2_MEMORIA_KIB: entero.min(19456),
    ARGON2_TIEMPO: entero.min(2),
    LOGIN_LIMITE: entero.positive(),
    LOGIN_VENTANA_S: entero.positive(),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    timeoutApagadoMs: variables.SHUTDOWN_TIMEOUT_MS,
    origenesCors: variables.CORS_ORIGENES,
    proxiesConfiables: variables.PROXIES_CONFIABLES,
    claveInterna: variables.INTERNAL_API_KEY,
    secretoJwt: variables.JWT_SECRET,
    puerto: variables.IDENTITY_PORT,
    urlBase: variables.IDENTITY_DATABASE_URL,
    jwtExpiraMin: variables.JWT_EXPIRA_MIN,
    argon2MemoriaKib: variables.ARGON2_MEMORIA_KIB,
    argon2Tiempo: variables.ARGON2_TIEMPO,
    loginLimite: variables.LOGIN_LIMITE,
    loginVentanaMs: variables.LOGIN_VENTANA_S * 1000,
  }));
