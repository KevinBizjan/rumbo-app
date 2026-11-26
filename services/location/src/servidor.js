import { cargarConfig } from '@rumbo/shared/config.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { apagarObservabilidad, registrarMetricasDelProceso } from '@rumbo/shared/observabilidad.js';
import { crearServidor } from '@rumbo/shared/servidor.js';
import { componer } from './composicion.js';
import { esquemaConfig } from './config.js';

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const { app, iniciar, alCerrar } = componer({ config, logger });
registrarMetricasDelProceso({ servicio: 'location' });
const servidor = crearServidor({
  app,
  puerto: config.puerto,
  alCerrar: async () => {
    await alCerrar();
    await apagarObservabilidad();
  },
  timeoutMs: config.timeoutApagadoMs,
  logger,
});
await iniciar();
await servidor.iniciar();
