import { cargarConfig } from '@rumbo/shared/config.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearServidor } from '@rumbo/shared/servidor.js';
import { componer } from './composicion.js';
import { esquemaConfig } from './config.js';

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const { app, iniciar, alCerrar } = componer({ config, logger });
const servidor = crearServidor({ app, puerto: config.puerto, alCerrar, timeoutMs: config.timeoutApagadoMs, logger });
await iniciar();
await servidor.iniciar();
