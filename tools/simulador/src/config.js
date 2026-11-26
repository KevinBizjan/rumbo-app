import { parseArgs } from 'node:util';
import { z } from 'zod';

export const esquemaEntorno = z
  .object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    JWT_SECRET: z.string().min(32),
    INTERNAL_API_KEY: z.string().min(16),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    LOCATION_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    nivelLog: variables.LOG_LEVEL,
    secretoJwt: variables.JWT_SECRET,
    claveInterna: variables.INTERNAL_API_KEY,
    urlTrips: `http://localhost:${variables.TRIPS_PORT}`,
    urlLocation: `http://localhost:${variables.LOCATION_PORT}`,
    urlBaseTrips: variables.TRIPS_DATABASE_URL,
  }));

const esquemaArgumentos = z.strictObject({
  choferes: z.coerce.number().int().positive(),
  'intervalo-ms': z.coerce.number().int().positive(),
  'duracion-s': z.coerce.number().int().positive(),
  'viajes-por-min': z.coerce.number().int().positive(),
});

const OPCIONES = {
  choferes: { type: 'string', default: '500' },
  'intervalo-ms': { type: 'string', default: '2000' },
  'duracion-s': { type: 'string', default: '180' },
  'viajes-por-min': { type: 'string', default: '20' },
};

export function leerArgumentos(argv) {
  const { values } = parseArgs({ args: argv, options: OPCIONES, strict: true });
  const resultado = esquemaArgumentos.safeParse(values);
  if (!resultado.success) throw new Error(resultado.error.issues.map((p) => `--${p.path[0]}: ${p.message}`).join('; '));
  const argumentos = resultado.data;
  return {
    choferes: argumentos.choferes,
    intervaloMs: argumentos['intervalo-ms'],
    duracionS: argumentos['duracion-s'],
    viajesPorMin: argumentos['viajes-por-min'],
  };
}
