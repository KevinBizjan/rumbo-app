import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { carpetaMigraciones } from '../../src/composicion.js';

const TABLAS = 'cobros, notificaciones, ofertas, viajes, choferes, zonas, parametros_tarifa, idempotencia';
let pool;

export async function baseLimpia() {
  pool ??= await prepararBaseDeTest(process.env.TRIPS_TEST_DATABASE_URL, carpetaMigraciones);
  await pool.query(`TRUNCATE ${TABLAS}`);
  return pool;
}

export async function cerrarBase() {
  await pool?.end();
  pool = undefined;
}
