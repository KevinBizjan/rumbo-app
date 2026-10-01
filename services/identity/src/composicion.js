import path from 'node:path';
import { crearPool } from '@rumbo/shared/db.js';
import { crearApp } from './infra/http/app.js';

export const carpetaMigraciones = path.join(import.meta.dirname, 'infra', 'db', 'migraciones');

export function componer({ config, logger }) {
  const pool = crearPool({ url: config.urlBase, logger });
  const app = crearApp({
    pool,
    carpetaMigraciones,
    origenesCors: config.origenesCors,
    claveInterna: config.claveInterna,
    logger,
  });
  return { app, alCerrar: () => pool.end() };
}
