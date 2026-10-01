import { z } from 'zod';

export const esquemaConfig = z
  .object({
    IDENTITY_PORT: z.coerce.number().int().min(1).max(65535),
  })
  .transform((variables) => ({
    puerto: variables.IDENTITY_PORT,
  }));
