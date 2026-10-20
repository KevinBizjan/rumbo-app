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
import { AHORA, crearChofer, ofertaDePrueba, viajeDePrueba } from './datos.js';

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

    test('listarDelViaje devuelve todas las ofertas del viaje ordenadas por orden y ninguna de otro viaje', async () => {
      const viaje = await viajes.crear(viajeDePrueba());
      const otroViaje = await viajes.crear(viajeDePrueba());
      const tercera = ofertaDePrueba({
        viajeId: viaje.id, choferId: await crearChofer(choferes), orden: 3, oleada: 2, estado: 'en_espera', venceEn: null,
      });
      const primera = ofertaDePrueba({ viajeId: viaje.id, choferId: await crearChofer(choferes), orden: 1 });
      const segunda = ofertaDePrueba({ viajeId: viaje.id, choferId: await crearChofer(choferes), orden: 2 });
      const ajena = ofertaDePrueba({ viajeId: otroViaje.id, choferId: await crearChofer(choferes) });
      for (const oferta of [tercera, primera, segunda, ajena]) await ofertas.crear(oferta);

      assert.deepEqual(await ofertas.listarDelViaje(viaje.id), [primera, segunda, tercera]);
      assert.deepEqual(await ofertas.listarDelViaje(randomUUID()), []);
    });

    test('listarVigentesDelChofer devuelve solo las pendientes que no vencieron, la que vence antes primero', async () => {
      const choferId = await crearChofer(choferes);
      const crear = async (cambios) => {
        const oferta = ofertaDePrueba({ viajeId: (await viajes.crear(viajeDePrueba())).id, choferId, ...cambios });
        await ofertas.crear(oferta);
        return oferta;
      };
      const tarde = await crear({ venceEn: new Date('2026-10-01T12:00:30.000Z') });
      const temprano = await crear({ venceEn: new Date('2026-10-01T12:00:10.000Z') });
      await crear({ venceEn: AHORA });
      await crear({ estado: 'en_espera', venceEn: null });
      await crear({ estado: 'aceptada' });
      await crear({ estado: 'vencida' });
      await crear({ estado: 'cancelada' });
      await ofertas.crear(ofertaDePrueba({ viajeId: (await viajes.crear(viajeDePrueba())).id, choferId: await crearChofer(choferes) }));

      assert.deepEqual(await ofertas.listarVigentesDelChofer(choferId, AHORA), [temprano, tarde]);
    });

    test('guardar escribe estado, vencimiento y respuesta de una oferta existente', async () => {
      const oferta = await ofertaNueva({ estado: 'en_espera', venceEn: null });
      await ofertas.crear(oferta);

      oferta.promover(new Date('2026-10-01T12:00:40.000Z'));
      await ofertas.guardar(oferta);
      assert.deepEqual(await ofertas.buscarPorViajeYChofer(oferta.viajeId, oferta.choferId), oferta);

      oferta.aceptar(AHORA);
      await ofertas.guardar(oferta);
      assert.deepEqual(await ofertas.buscarPorViajeYChofer(oferta.viajeId, oferta.choferId), oferta);
    });

    test('guardar una oferta que no existe lanza NO_ENCONTRADO', async () => {
      const oferta = await ofertaNueva();

      await assert.rejects(ofertas.guardar(oferta), { codigo: 'NO_ENCONTRADO' });
    });

    test('cancelarAbiertas cancela las pendientes y en espera del viaje y deja el resto como estaba', async () => {
      const viaje = await viajes.crear(viajeDePrueba());
      const otroViaje = await viajes.crear(viajeDePrueba());
      const nuevas = {};
      for (const estado of ['pendiente', 'en_espera', 'aceptada', 'vencida']) {
        const venceEn = estado === 'en_espera' ? null : AHORA;
        nuevas[estado] = ofertaDePrueba({ viajeId: viaje.id, choferId: await crearChofer(choferes), estado, venceEn });
        await ofertas.crear(nuevas[estado]);
      }
      const ajena = ofertaDePrueba({ viajeId: otroViaje.id, choferId: await crearChofer(choferes) });
      await ofertas.crear(ajena);

      await ofertas.cancelarAbiertas(viaje.id);

      const estados = new Map((await ofertas.listarDelViaje(viaje.id)).map((oferta) => [oferta.id, oferta.estado]));
      assert.deepEqual(estados, new Map([
        [nuevas.pendiente.id, 'cancelada'],
        [nuevas.en_espera.id, 'cancelada'],
        [nuevas.aceptada.id, 'aceptada'],
        [nuevas.vencida.id, 'vencida'],
      ]));
      assert.equal((await ofertas.buscarPorViajeYChofer(ajena.viajeId, ajena.choferId)).estado, 'pendiente');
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
