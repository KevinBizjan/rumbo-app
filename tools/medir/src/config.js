import { parseArgs } from 'node:util';
import { z } from 'zod';

export const ESCENARIOS = { base: 'ingenuo', ingenuo: 'ingenuo', optimizado: 'optimizado' };

export const esquemaEntorno = z
  .object({
    JWT_SECRET: z.string().min(32),
    INTERNAL_API_KEY: z.string().min(16),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    LOCATION_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_DATABASE_URL: z.url(),
    LOCATION_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    secretoJwt: variables.JWT_SECRET,
    claveInterna: variables.INTERNAL_API_KEY,
    urlTrips: `http://localhost:${variables.TRIPS_PORT}`,
    urlLocation: `http://localhost:${variables.LOCATION_PORT}`,
    urlBaseTrips: variables.TRIPS_DATABASE_URL,
    urlBaseLocation: variables.LOCATION_DATABASE_URL,
  }));

const esquemaArgumentos = z.strictObject({
  escenario: z.enum(Object.keys(ESCENARIOS)),
  corridas: z.coerce.number().int().positive(),
  'duracion-s': z.coerce.number().int().min(30),
  choferes: z.coerce.number().int().positive(),
  salida: z.string().min(1).optional(),
});

const OPCIONES = {
  escenario: { type: 'string' },
  corridas: { type: 'string', default: '3' },
  'duracion-s': { type: 'string', default: '60' },
  choferes: { type: 'string', default: '500' },
  salida: { type: 'string' },
};

export function leerArgumentos(argv) {
  const { values } = parseArgs({ args: argv, options: OPCIONES, strict: true });
  const resultado = esquemaArgumentos.safeParse(values);
  if (!resultado.success) throw new Error(resultado.error.issues.map((p) => `--${p.path[0]}: ${p.message}`).join('; '));
  const argumentos = resultado.data;
  return {
    escenario: argumentos.escenario,
    corridas: argumentos.corridas,
    duracionS: argumentos['duracion-s'],
    choferes: argumentos.choferes,
    salida: argumentos.salida,
  };
}

export const BLOQUEOS = ['off', 'on'];

export const esquemaEntornoCarrera = z
  .object({
    JWT_SECRET: z.string().min(32),
    INTERNAL_API_KEY: z.string().min(16),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    secretoJwt: variables.JWT_SECRET,
    claveInterna: variables.INTERNAL_API_KEY,
    urlTrips: `http://localhost:${variables.TRIPS_PORT}`,
    urlBaseTrips: variables.TRIPS_DATABASE_URL,
  }));

const esquemaArgumentosCarrera = z.strictObject({
  bloqueo: z.enum(BLOQUEOS),
  corridas: z.coerce.number().int().positive(),
  viajes: z.coerce.number().int().positive(),
  aceptaciones: z.coerce.number().int().min(2),
  salida: z.string().min(1).optional(),
});

const OPCIONES_CARRERA = {
  bloqueo: { type: 'string' },
  corridas: { type: 'string', default: '3' },
  viajes: { type: 'string', default: '100' },
  aceptaciones: { type: 'string', default: '50' },
  salida: { type: 'string' },
};

export function leerArgumentosCarrera(argv) {
  const { values } = parseArgs({ args: argv, options: OPCIONES_CARRERA, strict: true });
  const resultado = esquemaArgumentosCarrera.safeParse(values);
  if (!resultado.success) throw new Error(resultado.error.issues.map((p) => `--${p.path[0]}: ${p.message}`).join('; '));
  return resultado.data;
}
