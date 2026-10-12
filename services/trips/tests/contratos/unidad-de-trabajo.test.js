import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioViajesPg } from '../../src/infra/db/repositorio-viajes-pg.js';
import { crearUowPg } from '../../src/infra/db/uow-pg.js';
import { crearRepositorioViajesMemoria } from '../../src/infra/memoria/repositorio-viajes-memoria.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { crearUowMemoria } from '../../src/infra/memoria/uow-memoria.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { viajeDePrueba } from './datos.js';

function contratoDeLaUnidadDeTrabajo(nombre, adaptador) {
  describe(`UnidadDeTrabajo (${nombre})`, () => {
    let uow;
    let viajes;
    beforeEach(async () => {
      ({ uow, viajes } = await adaptador.preparar());
    });
    after(() => adaptador.cerrar());

    test('confirma lo escrito dentro del trabajo y devuelve su resultado', async () => {
      const viaje = viajeDePrueba();

      const resultado = await uow.ejecutar(async (repositorios) => {
        await repositorios.viajes.crear(viaje);
        return 'listo';
      });

      assert.equal(resultado, 'listo');
      assert.equal((await viajes.buscarPorId(viaje.id)).id, viaje.id);
    });

    test('si el trabajo lanza no queda nada escrito y el error llega a quien llamó', async () => {
      const viaje = viajeDePrueba();

      await assert.rejects(
        uow.ejecutar(async (repositorios) => {
          await repositorios.viajes.crear(viaje);
          throw new Error('falló a mitad de camino');
        }),
        { message: 'falló a mitad de camino' },
      );

      assert.equal(await viajes.buscarPorId(viaje.id), null);
    });

    test('dentro del trabajo se ve lo propio y fuera no se ve hasta confirmar', async () => {
      const viaje = viajeDePrueba();
      let desdeFuera;

      await uow.ejecutar(async (repositorios) => {
        await repositorios.viajes.crear(viaje);
        desdeFuera = await viajes.buscarPorId(viaje.id);
        assert.equal((await repositorios.viajes.buscarPorId(viaje.id)).id, viaje.id);
      });

      assert.equal(desdeFuera, null);
    });

    test('veinte ejecuciones que bloquean el mismo viaje se esperan y ninguna pisa a otra', async () => {
      const viaje = viajeDePrueba();
      await viajes.crear(viaje);

      await Promise.all(Array.from({ length: 20 }, () => uow.ejecutar(async (repositorios) => {
        const actual = await repositorios.viajes.bloquearPorId(viaje.id);
        actual.distanciaRealM = (actual.distanciaRealM ?? 0) + 1;
        await repositorios.viajes.guardar(actual);
      })));

      const final = await viajes.buscarPorId(viaje.id);
      assert.equal(final.distanciaRealM, 20);
      assert.equal(final.version, 21);
    });
  });
}

contratoDeLaUnidadDeTrabajo('memoria', {
  async preparar() {
    const tablas = crearTablasMemoria();
    return { uow: crearUowMemoria(tablas), viajes: crearRepositorioViajesMemoria(tablas) };
  },
  async cerrar() {},
});

contratoDeLaUnidadDeTrabajo('pg', {
  async preparar() {
    const pool = await baseLimpia();
    return { uow: crearUowPg(pool), viajes: crearRepositorioViajesPg(pool) };
  },
  cerrar: cerrarBase,
});
