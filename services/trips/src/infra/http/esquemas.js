import { z } from 'zod';
import { LIMITE_MAXIMO, LIMITE_POR_DEFECTO } from '../../dominio/casos-de-uso/listar-mis-viajes.js';
import { ESTADOS, ESTADOS_NO_TERMINALES } from '../../dominio/estados.js';
import { decodificarCursor } from './cursor.js';

// Los enteros de la base son de 32 bits: sin tope, un valor enorme llegaría a PostgreSQL y daría un 500.
const MAXIMO_CENTAVOS = 1_000_000_000;
const MAXIMO_RADIO_M = 1_000_000;

const punto = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const esquemaViaje = z.strictObject({ origen: punto, destino: punto });

export const esquemaViajeProgramado = z.strictObject({
  origen: punto,
  destino: punto,
  programadoPara: z.iso.datetime({ offset: true }).transform((texto) => new Date(texto)),
});

export const esquemaIdDeViaje = z.strictObject({ id: z.uuid() });

export const esquemaCancelacion = z.strictObject({
  motivo: z.string().trim().min(1).max(500).optional(),
});

export const esquemaPerfil = z.strictObject({
  nombre: z.string().trim().min(1).max(100),
  patente: z.string().trim().min(1).max(20),
  modelo: z.string().trim().min(1).max(100),
});

export const esquemaDisponibilidad = z.strictObject({ disponible: z.boolean() });

export const esquemaConsultaDeViajes = z.strictObject({
  estado: z.enum(ESTADOS).optional(),
  limite: z.coerce.number().int().min(1).max(LIMITE_MAXIMO).default(LIMITE_POR_DEFECTO),
  desde: z.string().max(200).refine((texto) => decodificarCursor(texto) !== null, 'Cursor inválido').transform(decodificarCursor).optional(),
});

export const esquemaConsultaDeOperador = z.strictObject({ estado: z.enum(ESTADOS_NO_TERMINALES).optional() });

export const esquemaConsultaDeChoferes = z.strictObject({
  habilitado: z.enum(['true', 'false']).transform((texto) => texto === 'true').optional(),
});

export const esquemaIdDeChofer = z.strictObject({ id: z.uuid() });

// z.coerce.number convierte el texto vacío en 0: se exige al menos un carácter antes de convertir.
const coordenadaDeConsulta = (limite) => z.string().min(1).pipe(z.coerce.number().min(-limite).max(limite));

export const esquemaConsultaDeCercanos = z.strictObject({ lat: coordenadaDeConsulta(90), lng: coordenadaDeConsulta(180) });

export const esquemaHabilitacion = z.strictObject({ habilitado: z.boolean() });

const centavos = z.number().int().min(0).max(MAXIMO_CENTAVOS);

export const esquemaTarifa = z.strictObject({
  baseCent: centavos,
  porKmCent: centavos,
  porMinCent: centavos,
  minimaCent: centavos,
  distanciaMaxM: z.number().int().min(1).max(MAXIMO_CENTAVOS),
});

export const esquemaIdDeZona = z.strictObject({ id: z.uuid() });

export const esquemaZona = z.strictObject({
  nombre: z.string().trim().min(1).max(100),
  centro: punto,
  radioM: z.number().int().min(1).max(MAXIMO_RADIO_M),
  activa: z.boolean(),
});
