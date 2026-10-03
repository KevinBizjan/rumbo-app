import { z } from 'zod';

export const esquemaRegistro = z.strictObject({
  email: z.email().max(254),
  password: z.string(),
  nombre: z.string().trim().min(1).max(100),
  rol: z.enum(['pasajero', 'chofer']),
});

export const esquemaLogin = z.strictObject({
  email: z.string().max(254),
  password: z.string().max(128),
});
