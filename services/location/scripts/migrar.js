import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool, migrar } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { carpetaMigraciones } from '../src/composicion.js';
import { esquemaConfig } from '../src/config.js';

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const pool = crearPool({ url: config.urlBase, logger });
const aplicadas = await migrar(pool, carpetaMigraciones);
logger.info('Migraciones aplicadas', { servicio: 'location', aplicadas });
await pool.end();
