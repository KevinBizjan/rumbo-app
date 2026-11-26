import { parseArgs } from 'node:util';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { leerConfig, urlsDeBase } from './config.js';
import { ejecutarVerificaciones, resumirVerificaciones } from './lib/consistencia.js';

const escribir = (texto) => process.stdout.write(`${texto}\n`);

async function verificar(destino) {
  const pool = crearPool({ url: urlsDeBase(destino, process.env).trips, logger: crearLogger({ nivel: 'warn' }) });
  try {
    return resumirVerificaciones(await ejecutarVerificaciones(pool));
  } finally {
    await pool.end();
  }
}

try {
  const { values } = parseArgs({ args: process.argv.slice(2), options: { destino: { type: 'string' } }, strict: true });
  const { destino } = leerConfig({ DESTINO: values.destino ?? process.env.DESTINO });
  escribir(`Verificando el dato final de la base de ${destino}`);
  const resumen = await verificar(destino);
  for (const linea of resumen.lineas) escribir(linea);
  escribir('');
  escribir(resumen.final);
  process.exit(resumen.fallas > 0 ? 1 : 0);
} catch (error) {
  escribir(`[falla] ${error.message}`);
  escribir('Uso: node k6/verificar.js [--destino desarrollo|produccion]');
  if (error.code === 'ECONNREFUSED') escribir('No hay una base en esa dirección: levantá el stack (npm run produccion:carga, o docker compose up -d en la raíz).');
  process.exit(1);
}
