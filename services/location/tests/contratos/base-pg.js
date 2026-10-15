import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { carpetaMigraciones } from '../../src/composicion.js';

const TABLAS = 'ultima_ubicacion, historial_ubicaciones';
let pool;

export async function baseLimpia() {
  pool ??= await prepararBaseDeTest(process.env.LOCATION_TEST_DATABASE_URL, carpetaMigraciones);
  await pool.query(`TRUNCATE ${TABLAS}`);
  return pool;
}

export async function cerrarBase() {
  await pool?.end();
  pool = undefined;
}
