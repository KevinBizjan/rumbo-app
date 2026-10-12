import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioChoferesPg } from '../../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioViajesPg } from '../../src/infra/db/repositorio-viajes-pg.js';
import { crearRepositorioChoferesMemoria } from '../../src/infra/memoria/repositorio-choferes-memoria.js';
import { crearRepositorioViajesMemoria } from '../../src/infra/memoria/repositorio-viajes-memoria.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { AHORA, crearChofer, viajeAsignado, viajeDePrueba } from './datos.js';

const DIEZ = '2026-10-02T10:00:00.000Z';
const ONCE = '2026-10-02T11:00:00.000Z';
const DOCE = '2026-10-02T12:00:00.000Z';
const TRECE = '2026-10-02T13:00:00.000Z';

function contratoDelRepositorioDeViajes(nombre, adaptador) {
  describe(`RepositorioViajes (${nombre})`, () => {
    let viajes;
    let choferes;
    beforeEach(async () => {
      ({ viajes, choferes } = await adaptador.preparar());
    });
    after(() => adaptador.cerrar());

    test('guarda un viaje y lo devuelve igual por crear, buscarPorId y bloquearPorId', async () => {
      const viaje = viajeDePrueba();

      const creado = await viajes.crear(viaje);

      assert.deepEqual(creado, viaje);
      assert.deepEqual(await viajes.buscarPorId(viaje.id), viaje);
      assert.deepEqual(await viajes.bloquearPorId(viaje.id), viaje);
    });

    test('devuelve null si el viaje no existe', async () => {
      assert.equal(await viajes.buscarPorId(randomUUID()), null);
      assert.equal(await viajes.bloquearPorId(randomUUID()), null);
    });

    test('guardar escribe los cambios, incrementa la versión y devuelve lo guardado', async () => {
      const choferId = await crearChofer(choferes);
      const viaje = await viajes.crear(viajeDePrueba());
      viaje.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: 10, ahora: AHORA });

      const guardado = await viajes.guardar(viaje);

      assert.equal(guardado.estado, 'asignado');
      assert.equal(guardado.choferId, choferId);
      assert.deepEqual(guardado.ventana, viaje.ventana);
      assert.equal(guardado.version, viaje.version + 1);
      assert.deepEqual(await viajes.buscarPorId(viaje.id), guardado);
    });

    test('guardar un viaje con una versión vieja lanza VIAJE_NO_DISPONIBLE y no pisa lo guardado', async () => {
      const original = await viajes.crear(viajeDePrueba());
      const copiaA = await viajes.buscarPorId(original.id);
      const copiaB = await viajes.buscarPorId(original.id);
      copiaA.cancelar({ actor: 'pasajero', ahora: AHORA });
      copiaB.cancelar({ actor: 'operador', motivo: 'otro', ahora: AHORA });
      await viajes.guardar(copiaA);

      await assert.rejects(viajes.guardar(copiaB), { codigo: 'VIAJE_NO_DISPONIBLE' });

      assert.equal((await viajes.buscarPorId(original.id)).estado, 'cancelado_pasajero');
    });

    test('guardar un viaje que no existe lanza VIAJE_NO_DISPONIBLE', async () => {
      await assert.rejects(viajes.guardar(viajeDePrueba()), { codigo: 'VIAJE_NO_DISPONIBLE' });
    });

    test('un chofer no puede tener dos viajes activos a la vez aunque las ventanas no se toquen', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE }));

      await assert.rejects(
        viajes.crear(viajeAsignado({ choferId, inicio: DOCE, fin: TRECE })),
        { codigo: 'CHOFER_OCUPADO' },
      );
    });

    test('un viaje en curso y uno en camino del mismo chofer tampoco conviven', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));

      await assert.rejects(
        viajes.crear(viajeAsignado({ choferId, inicio: DOCE, fin: TRECE, estado: 'chofer_en_camino' })),
        { codigo: 'CHOFER_OCUPADO' },
      );
    });

    test('dos programados del mismo chofer con ventanas solapadas lanzan CHOFER_OCUPADO', async () => {
      const choferId = await crearChofer(choferes);
      const programado = new Date(DIEZ);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: DOCE, programadoPara: programado }));

      await assert.rejects(
        viajes.crear(viajeAsignado({ choferId, inicio: ONCE, fin: TRECE, programadoPara: new Date(ONCE) })),
        { codigo: 'CHOFER_OCUPADO' },
      );
    });

    test('dos programados contiguos del mismo chofer sí conviven', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, programadoPara: new Date(DIEZ) }));

      const segundo = await viajes.crear(viajeAsignado({ choferId, inicio: ONCE, fin: DOCE, programadoPara: new Date(ONCE) }));

      assert.equal(segundo.estado, 'asignado');
    });

    test('un programado y un inmediato con ventanas disjuntas conviven', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, programadoPara: new Date(DIEZ) }));

      const inmediato = await viajes.crear(viajeAsignado({ choferId, inicio: DOCE, fin: TRECE }));

      assert.equal(inmediato.estado, 'asignado');
    });

    test('un inmediato en curso no puede pisar la ventana de un programado ya asignado', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: DOCE, programadoPara: new Date(DIEZ) }));

      await assert.rejects(
        viajes.crear(viajeAsignado({ choferId, inicio: ONCE, fin: TRECE, estado: 'en_curso' })),
        { codigo: 'CHOFER_OCUPADO' },
      );
    });

    test('dos choferes distintos pueden tener la misma ventana', async () => {
      const primero = await crearChofer(choferes);
      const segundo = await crearChofer(choferes);

      await viajes.crear(viajeAsignado({ choferId: primero, inicio: DIEZ, fin: ONCE }));
      const creado = await viajes.crear(viajeAsignado({ choferId: segundo, inicio: DIEZ, fin: ONCE }));

      assert.equal(creado.choferId, segundo);
    });

    test('un viaje terminado libera al chofer y a su ventana', async () => {
      const choferId = await crearChofer(choferes);
      const primero = await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));
      primero.finalizar({ distanciaRealM: 1000, duracionRealS: 300, precioFinalCent: 250000, baseTarifaFinal: 'estimacion', ahora: AHORA });
      await viajes.guardar(primero);

      const segundo = await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));

      assert.equal(segundo.estado, 'en_curso');
    });

    test('guardar que deja al chofer con dos viajes activos lanza CHOFER_OCUPADO y no cambia nada', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));
      const solicitado = await viajes.crear(viajeDePrueba());
      solicitado.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: 10, ahora: AHORA });

      await assert.rejects(viajes.guardar(solicitado), { codigo: 'CHOFER_OCUPADO' });

      assert.equal((await viajes.buscarPorId(solicitado.id)).estado, 'solicitado');
    });

    test('registra un cobro por viaje y lo devuelve', async () => {
      const viaje = await viajes.crear(viajeDePrueba());
      const cobro = { id: randomUUID(), viajeId: viaje.id, montoCent: 366000, estado: 'aprobado', referencia: 'ref-1', creadoEn: AHORA };

      await viajes.registrarCobro(cobro);

      assert.deepEqual(await viajes.buscarCobro(viaje.id), cobro);
      assert.equal(await viajes.buscarCobro(randomUUID()), null);
    });

    test('un segundo cobro del mismo viaje se rechaza y queda el primero', async () => {
      const viaje = await viajes.crear(viajeDePrueba());
      const primero = { id: randomUUID(), viajeId: viaje.id, montoCent: 100, estado: 'aprobado', referencia: 'a', creadoEn: AHORA };
      await viajes.registrarCobro(primero);

      await assert.rejects(viajes.registrarCobro({ ...primero, id: randomUUID(), montoCent: 200, referencia: 'b' }));

      assert.deepEqual(await viajes.buscarCobro(viaje.id), primero);
    });
  });
}

contratoDelRepositorioDeViajes('memoria', {
  async preparar() {
    const tablas = crearTablasMemoria();
    return { viajes: crearRepositorioViajesMemoria(tablas), choferes: crearRepositorioChoferesMemoria(tablas) };
  },
  async cerrar() {},
});

contratoDelRepositorioDeViajes('pg', {
  async preparar() {
    const pool = await baseLimpia();
    return { viajes: crearRepositorioViajesPg(pool), choferes: crearRepositorioChoferesPg(pool) };
  },
  cerrar: cerrarBase,
});
