import { cargarConfig } from '@rumbo/shared/config.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { leerArgumentos, esquemaEntorno } from './config.js';
import { simular } from './simulador.js';

const entorno = cargarConfig(esquemaEntorno, process.env);
// Los logs van por stderr para que stdout lleve solo el resumen JSON.
const logger = crearLogger({ nivel: entorno.nivelLog, escribir: (linea) => process.stderr.write(`${linea}\n`) });

let parametros;
try {
  parametros = leerArgumentos(process.argv.slice(2));
} catch (error) {
  logger.error('Argumentos inválidos', { detalle: error.message });
  process.exit(1);
}

const resumen = await simular({ entorno, parametros, logger });
process.stdout.write(`${JSON.stringify(resumen, null, 2)}\n`);
