import { z } from 'zod';

export const esquemaConfig = z
  .object({
    TRIPS_PORT: z.coerce.number().int().min(1).max(65535),
  })
  .transform((variables) => ({
    puerto: variables.TRIPS_PORT,
  }));
