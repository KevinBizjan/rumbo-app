import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { crearRepositorioChoferesPg } from '../../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioOfertasPg } from '../../src/infra/db/repositorio-ofertas-pg.js';
import { crearRepositorioViajesPg } from '../../src/infra/db/repositorio-viajes-pg.js';
import { crearRepositorioChoferesMemoria } from '../../src/infra/memoria/repositorio-choferes-memoria.js';
import { crearRepositorioOfertasMemoria } from '../../src/infra/memoria/repositorio-ofertas-memoria.js';
import { crearRepositorioViajesMemoria } from '../../src/infra/memoria/repositorio-viajes-memoria.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { baseLimpia, cerrarBase } from './base-pg.js';
import { AHORA, crearChofer, ofertaDePrueba, viajeAsignado, viajeDePrueba } from './datos.js';

const DIEZ = '2026-10-02T10:00:00.000Z';
const ONCE = '2026-10-02T11:00:00.000Z';
const DOCE = '2026-10-02T12:00:00.000Z';
const TRECE = '2026-10-02T13:00:00.000Z';

function contratoDelRepositorioDeViajes(nombre, adaptador) {
  describe(`RepositorioViajes (${nombre})`, () => {
    let viajes;
    let choferes;
    let ofertas;
    beforeEach(async () => {
      ({ viajes, choferes, ofertas } = await adaptador.preparar());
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

    test('buscarChoferesOcupados devuelve a los choferes con un viaje activo ahora, sin importar la ventana', async () => {
      const asignado = await crearChofer(choferes);
      const enCamino = await crearChofer(choferes);
      const enCurso = await crearChofer(choferes);
      const libre = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId: asignado, inicio: DIEZ, fin: ONCE }));
      await viajes.crear(viajeAsignado({ choferId: enCamino, inicio: DIEZ, fin: ONCE, estado: 'chofer_en_camino' }));
      await viajes.crear(viajeAsignado({ choferId: enCurso, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));
      const ventana = { inicio: new Date(TRECE), fin: new Date('2026-10-02T14:00:00.000Z') };

      const ocupados = await viajes.buscarChoferesOcupados({ choferIds: [asignado, enCamino, enCurso, libre], ventana });

      assert.deepEqual(ocupados.sort(), [asignado, enCamino, enCurso].sort());
    });

    test('buscarChoferesOcupados solo cuenta un programado asignado si su ventana se solapa; contiguo no', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, programadoPara: new Date(DIEZ) }));
      const consultar = (inicio, fin) => viajes.buscarChoferesOcupados({
        choferIds: [choferId], ventana: { inicio: new Date(inicio), fin: new Date(fin) },
      });

      assert.deepEqual(await consultar(ONCE, DOCE), []);
      assert.deepEqual(await consultar('2026-10-02T09:00:00.000Z', DIEZ), []);
      assert.deepEqual(await consultar('2026-10-02T10:30:00.000Z', '2026-10-02T11:30:00.000Z'), [choferId]);
    });

    test('buscarChoferesOcupados no cuenta viajes terminados ni choferes que no se pidieron', async () => {
      const terminado = await crearChofer(choferes);
      const ajeno = await crearChofer(choferes);
      const finalizado = await viajes.crear(viajeAsignado({ choferId: terminado, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));
      finalizado.finalizar({ distanciaRealM: 1000, duracionRealS: 300, precioFinalCent: 250000, baseTarifaFinal: 'estimacion', ahora: AHORA });
      await viajes.guardar(finalizado);
      await viajes.crear(viajeDePrueba());
      await viajes.crear(viajeAsignado({ choferId: ajeno, inicio: DIEZ, fin: ONCE, estado: 'en_curso' }));
      const ventana = { inicio: new Date(DIEZ), fin: new Date(ONCE) };

      assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [terminado], ventana }), []);
      assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [], ventana }), []);
    });

    test('buscarChoferesOcupados no repite al chofer que cumple por dos viajes', async () => {
      const choferId = await crearChofer(choferes);
      await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, programadoPara: new Date(DIEZ) }));
      await viajes.crear(viajeAsignado({ choferId, inicio: ONCE, fin: DOCE, programadoPara: new Date(ONCE) }));
      const ventana = { inicio: new Date('2026-10-02T10:30:00.000Z'), fin: new Date('2026-10-02T11:30:00.000Z') };

      assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana }), [choferId]);
    });

    describe('bloquearConOfertasVencidas', () => {
      const VENCE = new Date('2026-10-01T12:00:20.000Z');

      async function viajeConOferta(estadoDeOferta, venceEn, cambiosDelViaje = {}) {
        const choferId = await crearChofer(choferes);
        const viaje = await viajes.crear(viajeDePrueba(cambiosDelViaje));
        await ofertas.crear(ofertaDePrueba({ viajeId: viaje.id, choferId, estado: estadoDeOferta, venceEn }));
        return viaje;
      }

      test('devuelve los viajes con una oferta pendiente vencida, ordenados por id', async () => {
        const esperados = [];
        for (let i = 0; i < 3; i++) esperados.push((await viajeConOferta('pendiente', VENCE)).id);

        const bloqueados = await viajes.bloquearConOfertasVencidas({ ahora: VENCE, limite: 10 });

        assert.deepEqual(bloqueados.map((viaje) => viaje.id), esperados.sort());
        assert.ok(bloqueados.every((viaje) => viaje.estado === 'solicitado'));
      });

      test('el vencimiento es inclusivo: una oferta que vence justo ahora cuenta y una que vence después no', async () => {
        const vencida = await viajeConOferta('pendiente', VENCE);
        await viajeConOferta('pendiente', new Date(VENCE.getTime() + 1));

        const bloqueados = await viajes.bloquearConOfertasVencidas({ ahora: VENCE, limite: 10 });

        assert.deepEqual(bloqueados.map((viaje) => viaje.id), [vencida.id]);
      });

      test('ignora las ofertas que no están pendientes y los viajes que ya no buscan chofer', async () => {
        await viajeConOferta('vencida', VENCE);
        await viajeConOferta('en_espera', null);
        await viajeConOferta('cancelada', VENCE);
        await viajeConOferta('pendiente', VENCE, { estado: 'cancelado_pasajero', canceladoPor: 'pasajero' });

        assert.deepEqual(await viajes.bloquearConOfertasVencidas({ ahora: VENCE, limite: 10 }), []);
      });

      test('devuelve cada viaje una vez aunque tenga varias ofertas vencidas y respeta el límite', async () => {
        const viaje = await viajeConOferta('pendiente', VENCE);
        await ofertas.crear(ofertaDePrueba({ viajeId: viaje.id, choferId: await crearChofer(choferes), orden: 2, venceEn: VENCE }));
        await viajeConOferta('pendiente', VENCE);
        await viajeConOferta('pendiente', VENCE);

        assert.equal((await viajes.bloquearConOfertasVencidas({ ahora: VENCE, limite: 10 })).length, 3);
        assert.equal((await viajes.bloquearConOfertasVencidas({ ahora: VENCE, limite: 2 })).length, 2);
      });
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

    describe('viajes programados', () => {
      const programado = (cambios) => viajeDePrueba({
        estado: 'programado',
        programadoPara: new Date('2026-10-02T14:00:00.000Z'),
        busquedaDesde: new Date('2026-10-02T13:30:00.000Z'),
        ...cambios,
      });
      const ids = (lista) => lista.map((viaje) => viaje.id);

      test('bloquearProgramadosParaBuscar devuelve solo los programados cuya búsqueda ya corresponde y todavía no empezó', async () => {
        const listo = await viajes.crear(programado({ busquedaDesde: new Date(ONCE) }));
        const justo = await viajes.crear(programado({ busquedaDesde: new Date(DOCE) }));
        await viajes.crear(programado({ busquedaDesde: new Date(TRECE) }));
        await viajes.crear(programado({ busquedaDesde: new Date(ONCE), busquedaIniciadaEn: new Date(ONCE) }));
        await viajes.crear(programado({ busquedaDesde: new Date(ONCE), estado: 'cancelado_pasajero' }));
        await viajes.crear(viajeDePrueba());

        const pendientes = await viajes.bloquearProgramadosParaBuscar({ ahora: new Date(DOCE), limite: 10 });

        assert.deepEqual(ids(pendientes), [listo.id, justo.id].sort());
        assert.equal(pendientes[0].busquedaIniciadaEn, null);
      });

      test('bloquearProgramadosParaBuscar respeta el límite y los ordena por id', async () => {
        const creados = [];
        for (let i = 0; i < 4; i += 1) creados.push(await viajes.crear(programado({ busquedaDesde: new Date(ONCE) })));

        const dos = await viajes.bloquearProgramadosParaBuscar({ ahora: new Date(DOCE), limite: 2 });

        assert.deepEqual(ids(dos), ids(creados).sort().slice(0, 2));
      });

      test('un programado con la búsqueda marcada deja de aparecer', async () => {
        const viaje = await viajes.crear(programado({ busquedaDesde: new Date(ONCE) }));
        viaje.registrarInicioDeBusqueda({ ahora: new Date(DOCE) });

        const guardado = await viajes.guardar(viaje);

        assert.deepEqual(guardado.busquedaIniciadaEn, new Date(DOCE));
        assert.deepEqual(await viajes.bloquearProgramadosParaBuscar({ ahora: new Date(TRECE), limite: 10 }), []);
      });

      test('buscarChoferesOcupados con incluirActivosAhora en false cuenta solo las ventanas que se solapan', async () => {
        const choferId = await crearChofer(choferes);
        await viajes.crear(viajeAsignado({ choferId, estado: 'en_curso', inicio: DIEZ, fin: ONCE }));
        const despues = { inicio: new Date(TRECE), fin: new Date('2026-10-02T14:00:00.000Z') };
        const encima = { inicio: new Date('2026-10-02T10:30:00.000Z'), fin: new Date(DOCE) };

        assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana: despues }), [choferId]);
        assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana: despues, incluirActivosAhora: false }), []);
        assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana: encima, incluirActivosAhora: false }), [choferId]);
      });

      test('buscarChoferesOcupados con incluirActivosAhora en false sigue contando los programados asignados que se solapan', async () => {
        const choferId = await crearChofer(choferes);
        await viajes.crear(viajeAsignado({ choferId, programadoPara: new Date(ONCE), inicio: DIEZ, fin: ONCE }));
        const solapada = { inicio: new Date('2026-10-02T10:30:00.000Z'), fin: new Date(DOCE) };
        const contigua = { inicio: new Date(ONCE), fin: new Date(DOCE) };

        assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana: solapada, incluirActivosAhora: false }), [choferId]);
        assert.deepEqual(await viajes.buscarChoferesOcupados({ choferIds: [choferId], ventana: contigua, incluirActivosAhora: false }), []);
      });
    });

    describe('listados', () => {
      const antes = (segundos) => new Date(AHORA.getTime() - segundos * 1000);
      const ids = (lista) => lista.map((viaje) => viaje.id);
      const todos = { estado: null, despuesDe: null, limite: 50 };

      test('listarDelUsuario devuelve solo los viajes del pasajero, del más nuevo al más viejo', async () => {
        const pasajeroId = randomUUID();
        const viejo = await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(30) }));
        const nuevo = await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(10) }));
        await viajes.crear(viajeDePrueba({ creadoEn: antes(20) }));

        const propios = await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos });

        assert.deepEqual(ids(propios), [nuevo.id, viejo.id]);
        assert.deepEqual(propios[0], nuevo);
      });

      test('listarDelUsuario del chofer devuelve los viajes que tiene asignados y no los de otro', async () => {
        const choferId = await crearChofer(choferes);
        const otroChoferId = await crearChofer(choferes);
        const finalizado = await viajes.crear(viajeDePrueba({ choferId, estado: 'finalizado', creadoEn: antes(20) }));
        const activo = await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, creadoEn: antes(10) }));
        await viajes.crear(viajeAsignado({ choferId: otroChoferId, inicio: DIEZ, fin: ONCE }));
        await viajes.crear(viajeDePrueba());

        const propios = await viajes.listarDelUsuario({ usuarioId: choferId, rol: 'chofer', ...todos });

        assert.deepEqual(ids(propios), [activo.id, finalizado.id]);
      });

      test('listarDelUsuario filtra por estado y respeta el límite', async () => {
        const pasajeroId = randomUUID();
        const cancelado = await viajes.crear(viajeDePrueba({ pasajeroId, estado: 'cancelado_pasajero', creadoEn: antes(5) }));
        await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(4) }));
        await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(3) }));

        const soloCancelados = await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos, estado: 'cancelado_pasajero' });
        const dos = await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos, limite: 2 });

        assert.deepEqual(ids(soloCancelados), [cancelado.id]);
        assert.equal(dos.length, 2);
      });

      test('listarDelUsuario con cursor sigue después del último viaje aunque entren viajes nuevos', async () => {
        const pasajeroId = randomUUID();
        const creados = [];
        for (const segundos of [40, 30, 20, 10]) creados.push(await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(segundos) })));
        const primera = await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos, limite: 2 });
        await viajes.crear(viajeDePrueba({ pasajeroId, creadoEn: antes(1) }));

        const ultimo = primera.at(-1);
        const segunda = await viajes.listarDelUsuario({
          usuarioId: pasajeroId, rol: 'pasajero', ...todos, limite: 2, despuesDe: { creadoEn: ultimo.creadoEn, id: ultimo.id },
        });

        assert.deepEqual(ids(primera), [creados[3].id, creados[2].id]);
        assert.deepEqual(ids(segunda), [creados[1].id, creados[0].id]);
      });

      test('listarDelUsuario desempata por id cuando los viajes se crearon en el mismo instante', async () => {
        const pasajeroId = randomUUID();
        for (let i = 0; i < 4; i += 1) await viajes.crear(viajeDePrueba({ pasajeroId }));

        const vistos = [];
        let despuesDe = null;
        for (let pagina = 0; pagina < 4; pagina += 1) {
          const [viaje] = await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos, limite: 1, despuesDe });
          vistos.push(viaje.id);
          despuesDe = { creadoEn: viaje.creadoEn, id: viaje.id };
        }

        assert.equal(new Set(vistos).size, 4);
        assert.deepEqual(vistos, [...vistos].sort().reverse());
        assert.deepEqual(await viajes.listarDelUsuario({ usuarioId: pasajeroId, rol: 'pasajero', ...todos, despuesDe }), []);
      });

      test('listarDelUsuario rechaza un rol que no tiene viajes propios', async () => {
        await assert.rejects(viajes.listarDelUsuario({ usuarioId: randomUUID(), rol: 'operador', ...todos }));
      });

      test('listarNoTerminales devuelve solo los viajes que siguen abiertos, del más nuevo al más viejo', async () => {
        const choferId = await crearChofer(choferes);
        const solicitado = await viajes.crear(viajeDePrueba({ creadoEn: antes(30) }));
        const asignado = await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, creadoEn: antes(20) }));
        await viajes.crear(viajeDePrueba({ estado: 'finalizado', creadoEn: antes(10) }));
        await viajes.crear(viajeDePrueba({ estado: 'cancelado_operador', creadoEn: antes(9) }));
        await viajes.crear(viajeDePrueba({ estado: 'sin_choferes_disponibles', creadoEn: antes(8) }));

        const abiertos = await viajes.listarNoTerminales({ estado: null, limite: 50 });

        assert.deepEqual(ids(abiertos), [asignado.id, solicitado.id]);
      });

      test('listarNoTerminales filtra por estado y respeta el límite', async () => {
        const choferId = await crearChofer(choferes);
        await viajes.crear(viajeDePrueba({ creadoEn: antes(30) }));
        await viajes.crear(viajeDePrueba({ creadoEn: antes(25) }));
        const asignado = await viajes.crear(viajeAsignado({ choferId, inicio: DIEZ, fin: ONCE, creadoEn: antes(20) }));

        assert.deepEqual(ids(await viajes.listarNoTerminales({ estado: 'asignado', limite: 50 })), [asignado.id]);
        assert.deepEqual(await viajes.listarNoTerminales({ estado: 'finalizado', limite: 50 }), []);
        assert.equal((await viajes.listarNoTerminales({ estado: null, limite: 2 })).length, 2);
      });
    });
  });
}

contratoDelRepositorioDeViajes('memoria', {
  async preparar() {
    const tablas = crearTablasMemoria();
    return {
      viajes: crearRepositorioViajesMemoria(tablas),
      choferes: crearRepositorioChoferesMemoria(tablas),
      ofertas: crearRepositorioOfertasMemoria(tablas),
    };
  },
  async cerrar() {},
});

contratoDelRepositorioDeViajes('pg', {
  async preparar() {
    const pool = await baseLimpia();
    return {
      viajes: crearRepositorioViajesPg(pool),
      choferes: crearRepositorioChoferesPg(pool),
      ofertas: crearRepositorioOfertasPg(pool),
    };
  },
  cerrar: cerrarBase,
});
