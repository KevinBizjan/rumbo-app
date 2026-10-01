import { z } from 'zod';

export const esquemaDePrueba = z
  .object({
    PUERTO_DE_PRUEBA: z.coerce.number().int().min(1).max(65535),
    URL_DE_PRUEBA: z.url(),
  })
  .transform((variables) => ({ puerto: variables.PUERTO_DE_PRUEBA, url: variables.URL_DE_PRUEBA }));
