import { cargarConfig } from '@rumbo/shared/config.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { apagarObservabilidad, registrarMetricasDelProceso } from '@rumbo/shared/observabilidad.js';
import { crearServidor } from '@rumbo/shared/servidor.js';
import { componer } from './composicion.js';
import { esquemaConfig } from './config.js';

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const { app, workers, storeIdempotencia, alCerrar } = componer({ config, logger });
registrarMetricasDelProceso({ servicio: 'trips' });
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
await servidor.iniciar();
for (const worker of workers) worker.iniciar();

// Sin esquema todavía (antes de npm run setup) el servicio igual arranca; /ready informa el problema.
storeIdempotencia.purgarVencidas().then(
  (borradas) => logger.info('Claves de idempotencia vencidas purgadas', { borradas }),
  (error) => logger.warn('No se pudieron purgar las claves de idempotencia', { error }),
);
