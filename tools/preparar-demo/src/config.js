import { parseArgs } from 'node:util';
import { z } from 'zod';

export const esquemaEntorno = z
  .object({
    IDENTITY_PORT: z.coerce.number().int().min(1).max(65535),
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
    LOCATION_PORT: z.coerce.number().int().min(1).max(65535),
    IDENTITY_DATABASE_URL: z.url(),
    TRIPS_DATABASE_URL: z.url(),
  })
  .transform((variables) => ({
    puertos: { identity: variables.IDENTITY_PORT, trips: variables.TRIPS_PORT, location: variables.LOCATION_PORT },
    urlsDeBase: { identity: variables.IDENTITY_DATABASE_URL, trips: variables.TRIPS_DATABASE_URL },
  }));

const OPCIONES = {
  'sin-borrar': { type: 'boolean', default: false },
  'solo-comprobar': { type: 'boolean', default: false },
  si: { type: 'boolean', default: false },
};

export function leerArgumentos(argv) {
  const { values } = parseArgs({ args: argv, options: OPCIONES, strict: true });
  return { sinBorrar: values['sin-borrar'], soloComprobar: values['solo-comprobar'], confirmado: values.si };
}
