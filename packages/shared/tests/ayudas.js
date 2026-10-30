import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { crearPool, migrar } from '../src/db.js';
import { crearLogger } from '../src/logger.js';

export async function baseDeTestLimpia(carpetaMigraciones) {
  const pool = crearPool({ url: process.env.SHARED_TEST_DATABASE_URL, logger: crearLogger({ nivel: 'error' }) });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrar(pool, carpetaMigraciones);
  return pool;
}

export function crearLoggerDePrueba() {
  const lineas = [];
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineas.push(JSON.parse(linea)) });
  return { logger, lineas };
}

export async function levantar(app) {
  const servidor = app.listen(0);
  await once(servidor, 'listening');
  return {
    url: `http://localhost:${servidor.address().port}`,
    cerrar: () => new Promise((resolve) => servidor.close(resolve)),
  };
}

export function ejecutarNode(archivo, variables = {}, argumentos = []) {
  return new Promise((resolve) => {
    execFile(process.execPath, [...argumentos, archivo], { env: { ...process.env, ...variables } }, (error, stdout) => {
      const lineas = stdout.split('\n').filter(Boolean).map((linea) => JSON.parse(linea));
      resolve({ codigo: error?.code ?? 0, lineas });
    });
  });
}
