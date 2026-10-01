import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import express from 'express';
import { crearPool, migrar } from '../src/db.js';
import { crearRutasDeSalud } from '../src/salud.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const MIGRACIONES = path.join(import.meta.dirname, 'fixtures', 'migraciones');
const { logger } = crearLoggerDePrueba();
let pool;

function crearApp(poolDeLaApp) {
  const app = express();
  app.use(crearRutasDeSalud({ pool: poolDeLaApp, carpetaMigraciones: MIGRACIONES, logger }));
  return app;
}

async function pedir(app, ruta) {
  const { url, cerrar } = await levantar(app);
  const respuesta = await fetch(`${url}${ruta}`);
  const cuerpo = await respuesta.json();
  await cerrar();
  return { estado: respuesta.status, cuerpo };
}

before(async () => {
  pool = crearPool({ url: process.env.SHARED_TEST_DATABASE_URL, logger });
  await pool.query('DROP TABLE IF EXISTS schema_migrations, prueba_b, prueba_a');
});

after(() => pool.end());

test('/health responde vivo sin consultar la base', async () => {
  const poolCaido = crearPool({ url: 'postgres://nadie:nada@127.0.0.1:1/ninguna', logger });

  assert.deepEqual(await pedir(crearApp(poolCaido), '/health'), { estado: 200, cuerpo: { estado: 'vivo' } });
  await poolCaido.end();
});

test('/ready da 503 con migraciones pendientes y 200 después de migrar', async () => {
  const app = crearApp(pool);

  assert.deepEqual(await pedir(app, '/ready'), { estado: 503, cuerpo: { estado: 'no_listo', motivo: 'migraciones_pendientes' } });
  await migrar(pool, MIGRACIONES);
  assert.deepEqual(await pedir(app, '/ready'), { estado: 200, cuerpo: { estado: 'listo' } });
});

test('/ready da 503 si la base no responde', async () => {
  const poolCaido = crearPool({ url: 'postgres://nadie:nada@127.0.0.1:1/ninguna', logger });

  assert.deepEqual(await pedir(crearApp(poolCaido), '/ready'), {
    estado: 503,
    cuerpo: { estado: 'no_listo', motivo: 'base_no_disponible' },
  });
  await poolCaido.end();
});

test('/ready da 503 mientras el servicio se apaga', async () => {
  const app = crearApp(pool);
  app.locals.apagando = true;

  assert.deepEqual(await pedir(app, '/ready'), { estado: 503, cuerpo: { estado: 'no_listo', motivo: 'apagando' } });
});
