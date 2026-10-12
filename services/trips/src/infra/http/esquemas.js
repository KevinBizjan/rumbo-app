import { z } from 'zod';

const punto = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const esquemaViaje = z.strictObject({ origen: punto, destino: punto });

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
