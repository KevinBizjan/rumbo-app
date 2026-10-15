import { z } from 'zod';

export const RADIO_MAXIMO_M = 50_000;
export const LIMITE_MAXIMO = 100;

const NUMERO = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;
const ENTERO = /^\d+$/;

const numeroDeQuery = (esquema) => z.string().regex(NUMERO, 'Debe ser un número').transform(Number).pipe(esquema);
const enteroDeQuery = (esquema) => z.string().regex(ENTERO, 'Debe ser un entero').transform(Number).pipe(esquema);
const instante = z.iso.datetime().transform((texto) => new Date(texto));

const latitud = z.number().min(-90).max(90);
const longitud = z.number().min(-180).max(180);

export const esquemaUbicacion = z.strictObject({ lat: latitud, lng: longitud });

export const esquemaCandidatos = z.strictObject({
  lat: numeroDeQuery(latitud),
  lng: numeroDeQuery(longitud),
  radioM: enteroDeQuery(z.number().int().min(1).max(RADIO_MAXIMO_M)),
  limite: enteroDeQuery(z.number().int().min(1).max(LIMITE_MAXIMO)),
});

export const esquemaIdDeChofer = z.strictObject({ id: z.uuid() });

export const esquemaRecorrido = z
  .strictObject({ choferId: z.uuid(), desde: instante, hasta: instante })
  .refine(({ desde, hasta }) => desde <= hasta, { message: '"desde" no puede ser posterior a "hasta"', path: ['desde'] });
