import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { Oferta } from '../../src/dominio/oferta.js';
import { crearRepositorioChoferesPg } from '../../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioOfertasPg } from '../../src/infra/db/repositorio-ofertas-pg.js';
import { crearRepositorioViajesPg } from '../../src/infra/db/repositorio-viajes-pg.js';
import { crearRepositorioChoferesMemoria } from '../../src/infra/memoria/repositorio-choferes-memoria.js';
import { crearRepositorioOfertasMemoria } from '../../src/infra/memoria/repositorio-ofertas-memoria.js';
import { crearRepositorioViajesMemoria } from '../../src/infra/memoria/repositorio-viajes-memoria.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { AHORA, crearChofer, viajeDePrueba } from './datos.js';

function contratoDelRepositorioDeOfertas(nombre, adaptador) {
  describe(`RepositorioOfertas (${nombre})`, () => {
    let ofertas;
    let viajes;
    let choferes;
    beforeEach(async () => {
      ({ ofertas, viajes, choferes } = await adaptador.preparar());
    });
    after(() => adaptador.cerrar());

    async function ofertaNueva(cambios = {}) {
      const viaje = await viajes.crear(viajeDePrueba());
      const choferId = await crearChofer(choferes);
      return new Oferta({
        id: randomUUID(), viajeId: viaje.id, choferId, orden: 1, oleada: 1, estado: 'pendiente',
        venceEn: new Date('2026-10-01T12:00:20.000Z'), creadoEn: AHORA, respondidaEn: null, ...cambios,
      });
    }

    test('guarda una oferta y la encuentra por viaje y chofer con los mismos datos', async () => {
      const oferta = await ofertaNueva();

      await ofertas.crear(oferta);

      assert.deepEqual(await ofertas.buscarPorViajeYChofer(oferta.viajeId, oferta.choferId), oferta);
    });

    test('una oferta en espera guarda el vencimiento en null', async () => {
      const oferta = await ofertaNueva({ estado: 'en_espera', venceEn: null });

      await ofertas.crear(oferta);

      assert.equal((await ofertas.buscarPorViajeYChofer(oferta.viajeId, oferta.choferId)).venceEn, null);
    });

    test('devuelve null si el chofer no tiene oferta para ese viaje', async () => {
      const oferta = await ofertaNueva();
      await ofertas.crear(oferta);

      assert.equal(await ofertas.buscarPorViajeYChofer(oferta.viajeId, randomUUID()), null);
      assert.equal(await ofertas.buscarPorViajeYChofer(randomUUID(), oferta.choferId), null);
    });

    test('un chofer no puede tener dos ofertas para el mismo viaje', async () => {
      const oferta = await ofertaNueva();
      await ofertas.crear(oferta);

      await assert.rejects(ofertas.crear(new Oferta({ ...oferta, id: randomUUID() })));
    });
  });
}

contratoDelRepositorioDeOfertas('memoria', {
  async preparar() {
    const tablas = crearTablasMemoria();
    return {
      ofertas: crearRepositorioOfertasMemoria(tablas),
      viajes: crearRepositorioViajesMemoria(tablas),
      choferes: crearRepositorioChoferesMemoria(tablas),
    };
  },
  async cerrar() {},
});

contratoDelRepositorioDeOfertas('pg', {
  async preparar() {
    const pool = await baseLimpia();
    return {
      ofertas: crearRepositorioOfertasPg(pool),
      viajes: crearRepositorioViajesPg(pool),
      choferes: crearRepositorioChoferesPg(pool),
    };
  },
  cerrar: cerrarBase,
});
