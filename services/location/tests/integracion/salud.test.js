import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool, migrar } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { carpetaMigraciones, componer } from '../../src/composicion.js';
import { esquemaConfig } from '../../src/config.js';

test('/health responde siempre y /ready pasa de 503 a 200 cuando se aplican las migraciones', async () => {
  const config = cargarConfig(esquemaConfig, { ...process.env, LOCATION_DATABASE_URL: process.env.LOCATION_TEST_DATABASE_URL });
  const logger = crearLogger({ nivel: 'error', escribir: () => {} });
  const pool = crearPool({ url: config.urlBase, logger });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  const { app, alCerrar } = componer({ config, logger });
  const servidor = app.listen(0);
  await once(servidor, 'listening');
  const url = `http://localhost:${servidor.address().port}`;
  const leer = async (ruta) => {
    const respuesta = await fetch(`${url}${ruta}`);
    return { estado: respuesta.status, cuerpo: await respuesta.json() };
  };

  try {
    assert.deepEqual(await leer('/health'), { estado: 200, cuerpo: { estado: 'vivo' } });
    assert.deepEqual(await leer('/ready'), { estado: 503, cuerpo: { estado: 'no_listo', motivo: 'migraciones_pendientes' } });

    await migrar(pool, carpetaMigraciones);

    assert.deepEqual(await leer('/ready'), { estado: 200, cuerpo: { estado: 'listo' } });
    assert.deepEqual(await leer('/health'), { estado: 200, cuerpo: { estado: 'vivo' } });
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    await alCerrar();
    await pool.end();
  }
});
