import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioParametrosPg } from '../../src/infra/db/repositorio-parametros-pg.js';
import { crearRepositorioParametrosMemoria } from '../../src/infra/memoria/repositorio-parametros-memoria.js';
import { crearRepositorioParametrosConCache } from '../../src/infra/redis/repositorio-parametros-cache.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { abrirCacheRedis, opcionesConCacheMemoria } from './cache.js';

const TARIFA = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };

function contratoDelRepositorioDeParametros(nombre, adaptador) {
  describe(`RepositorioParametros (${nombre})`, () => {
    let parametros;
    beforeEach(async () => {
      parametros = await adaptador.preparar();
    });
    after(() => adaptador.cerrar());

    test('sin parámetros cargados obtener lanza SERVICIO_NO_DISPONIBLE', async () => {
      await assert.rejects(parametros.obtener(), { codigo: 'SERVICIO_NO_DISPONIBLE' });
    });

    test('guarda los parámetros y los devuelve iguales', async () => {
      const guardados = await parametros.guardar(TARIFA);

      assert.deepEqual(guardados, TARIFA);
      assert.deepEqual(await parametros.obtener(), TARIFA);
    });

    test('guardar de nuevo reemplaza los parámetros vigentes', async () => {
      await parametros.guardar(TARIFA);

      await parametros.guardar({ ...TARIFA, porKmCent: 100000, distanciaMaxM: 30000 });

      assert.deepEqual(await parametros.obtener(), { ...TARIFA, porKmCent: 100000, distanciaMaxM: 30000 });
    });
  });
}

contratoDelRepositorioDeParametros('memoria', {
  async preparar() {
    return crearRepositorioParametrosMemoria();
  },
  async cerrar() {},
});

contratoDelRepositorioDeParametros('pg', {
  async preparar() {
    return crearRepositorioParametrosPg(await baseLimpia());
  },
  cerrar: cerrarBase,
});

contratoDelRepositorioDeParametros('memoria con caché en memoria', {
  async preparar() {
    return crearRepositorioParametrosConCache({ base: crearRepositorioParametrosMemoria(), ...opcionesConCacheMemoria() });
  },
  async cerrar() {},
});

let redis;
contratoDelRepositorioDeParametros('pg con caché en Redis', {
  async preparar() {
    redis ??= await abrirCacheRedis('rumbo:test:parametros:');
    await redis.cache.borrar('tarifa');
    return crearRepositorioParametrosConCache({ base: crearRepositorioParametrosPg(await baseLimpia()), ...redis.opciones });
  },
  async cerrar() {
    await redis?.cache.cerrar();
    redis = undefined;
    await cerrarBase();
  },
});
