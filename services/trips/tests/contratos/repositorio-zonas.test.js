import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioZonasPg } from '../../src/infra/db/repositorio-zonas-pg.js';
import { crearRepositorioZonasMemoria } from '../../src/infra/memoria/repositorio-zonas-memoria.js';
import { crearRepositorioZonasConCache } from '../../src/infra/redis/repositorio-zonas-cache.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { abrirCacheRedis, opcionesConCacheMemoria } from './cache.js';

function zona(cambios = {}) {
  return { id: randomUUID(), nombre: 'Resistencia', centro: { lat: -27.4512, lng: -58.9867 }, radioM: 15000, activa: true, ...cambios };
}

function contratoDelRepositorioDeZonas(nombre, adaptador) {
  describe(`RepositorioZonas (${nombre})`, () => {
    let zonas;
    beforeEach(async () => {
      zonas = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('sin zonas cargadas las listas están vacías', async () => {
      assert.deepEqual(await zonas.listar(), []);
      assert.deepEqual(await zonas.listarActivas(), []);
    });

    test('guarda una zona y la lista con los mismos datos', async () => {
      const resistencia = zona();

      const guardada = await zonas.guardar(resistencia);

      assert.deepEqual(guardada, resistencia);
      assert.deepEqual(await zonas.listar(), [resistencia]);
    });

    test('guardar con el mismo id reemplaza la zona y no agrega otra', async () => {
      const resistencia = zona();
      await zonas.guardar(resistencia);

      await zonas.guardar({ ...resistencia, radioM: 8000, activa: false });

      assert.deepEqual(await zonas.listar(), [{ ...resistencia, radioM: 8000, activa: false }]);
    });

    test('listarActivas deja afuera las desactivadas y ambas listas salen ordenadas por nombre', async () => {
      const norte = zona({ nombre: 'Norte' });
      const centro = zona({ nombre: 'Centro', activa: false });
      const sur = zona({ nombre: 'Sur' });
      for (const z of [sur, norte, centro]) await zonas.guardar(z);

      assert.deepEqual((await zonas.listar()).map((z) => z.nombre), ['Centro', 'Norte', 'Sur']);
      assert.deepEqual((await zonas.listarActivas()).map((z) => z.nombre), ['Norte', 'Sur']);
    });
  });
}

contratoDelRepositorioDeZonas('memoria', {
  async preparar() {
    return crearRepositorioZonasMemoria();
  },
  async cerrar() {},
});

contratoDelRepositorioDeZonas('pg', {
  async preparar() {
    return crearRepositorioZonasPg(await baseLimpia());
  },
  cerrar: cerrarBase,
});

contratoDelRepositorioDeZonas('memoria con caché en memoria', {
  async preparar() {
    return crearRepositorioZonasConCache({ base: crearRepositorioZonasMemoria(), ...opcionesConCacheMemoria() });
  },
  async cerrar() {},
});

let redis;
contratoDelRepositorioDeZonas('pg con caché en Redis', {
  async preparar() {
    redis ??= await abrirCacheRedis('rumbo:test:zonas:');
    await redis.cache.borrar('zonas', 'zonas-activas');
    return crearRepositorioZonasConCache({ base: crearRepositorioZonasPg(await baseLimpia()), ...redis.opciones });
  },
  async cerrar() {
    await redis?.cache.cerrar();
    redis = undefined;
    await cerrarBase();
  },
});
