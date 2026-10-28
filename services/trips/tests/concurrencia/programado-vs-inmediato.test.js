import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarProgramado, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
  verificarConsistencia, viajesActivosPorChofer,
} from '../ayudas.js';

const { choferA, choferB, pasajeroA, pasajeroB } = USUARIOS;
const UN_MINUTO = 60_000;
const RONDAS = 10;
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  for (const chofer of [choferA, choferB]) {
    await sembrarChofer(trips.base, { id: chofer.id, disponible: true });
    ubicarChofer(ubicaciones, chofer.id);
  }
});

after(() => trips.cerrar());

const dentroDe = (minutos) => new Date(Date.now() + minutos * UN_MINUTO);
const aceptar = (usuario, viaje) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(usuario) });

// Un programado cuya búsqueda ya corresponde (empezó hace 25 minutos) y cuya ventana se pisa con la de un viaje inmediato de ahora.
const programadoParaYa = (cambios = {}) => sembrarProgramado(trips.base, { programadoPara: dentroDe(5), antelacionMin: 30, ...cambios });

async function marcarBusquedaIniciada(viaje) {
  await trips.base.query('UPDATE viajes SET busqueda_iniciada_en = now() WHERE id = $1', [viaje.id]);
}

async function datosDelViaje(viaje) {
  const { rows: [fila] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
  return fila;
}

test('carrera (b): un programado empieza su búsqueda mientras el chofer acepta un inmediato que se solapa; el chofer nunca queda con las dos ventanas', async () => {
  for (let ronda = 0; ronda < RONDAS; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const inmediato = await sembrarViaje(trips.base);
    await sembrarOferta(trips.base, { viajeId: inmediato.id, choferId: choferA.id });
    const programado = await programadoParaYa({ pasajeroId: pasajeroB.id });

    const [procesados, aceptacion] = await Promise.all([trips.casosDeUso.iniciarBusquedaProgramados(), aceptar(choferA, inmediato)]);

    assert.equal(procesados, 1, `ronda ${ronda}`);
    assert.equal(aceptacion.estado, 200, `ronda ${ronda}`);
    assert.deepEqual(await datosDelViaje(inmediato), { estado: 'asignado', chofer_id: choferA.id }, `ronda ${ronda}`);
    const { rows: ofertas } = await trips.base.query('SELECT chofer_id FROM ofertas WHERE viaje_id = $1', [programado.id]);
    const ofertados = ofertas.map((oferta) => oferta.chofer_id);
    assert.ok(ofertados.includes(choferB.id), `ronda ${ronda}: el chofer libre siempre recibe la oferta`);

    if (ofertados.includes(choferA.id)) {
      const rechazo = await aceptar(choferA, programado);
      assert.deepEqual([rechazo.estado, rechazo.cuerpo.error.codigo], [409, 'CHOFER_OCUPADO'], `ronda ${ronda}: ocupado por el inmediato`);
      assert.equal((await datosDelViaje(programado)).estado, 'programado', `ronda ${ronda}`);
    }
    const tomado = await aceptar(choferB, programado);
    assert.equal(tomado.estado, 200, `ronda ${ronda}`);
    assert.deepEqual(await datosDelViaje(programado), { estado: 'asignado', chofer_id: choferB.id }, `ronda ${ronda}`);
    await verificarConsistencia(trips.base, `ronda ${ronda}`);
  }
});

test('carrera (b): el chofer acepta a la vez un inmediato y un programado que se solapan, con un ciclo de búsqueda en marcha: gana uno solo', async () => {
  for (let ronda = 0; ronda < RONDAS; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const inmediato = await sembrarViaje(trips.base);
    await sembrarOferta(trips.base, { viajeId: inmediato.id, choferId: choferA.id });
    const programado = await programadoParaYa({ pasajeroId: pasajeroB.id });
    await marcarBusquedaIniciada(programado);
    await sembrarOferta(trips.base, { viajeId: programado.id, choferId: choferA.id });
    await sembrarProgramado(trips.base, { programadoPara: dentroDe(35), antelacionMin: 40 });

    const [aceptacionInmediato, aceptacionProgramado] = await Promise.all([
      aceptar(choferA, inmediato),
      aceptar(choferA, programado),
      trips.casosDeUso.iniciarBusquedaProgramados(),
    ]);

    assert.deepEqual([aceptacionInmediato.estado, aceptacionProgramado.estado].sort(), [200, 409], `ronda ${ronda}`);
    const rechazada = aceptacionInmediato.estado === 409 ? aceptacionInmediato : aceptacionProgramado;
    assert.equal(rechazada.cuerpo.error.codigo, 'CHOFER_OCUPADO', `ronda ${ronda}`);
    const [ganado, perdido] = aceptacionInmediato.estado === 200 ? [inmediato, programado] : [programado, inmediato];
    assert.deepEqual(await datosDelViaje(ganado), { estado: 'asignado', chofer_id: choferA.id }, `ronda ${ronda}`);
    assert.equal((await datosDelViaje(perdido)).chofer_id, null, `ronda ${ronda}`);
    assert.ok(['solicitado', 'programado'].includes((await datosDelViaje(perdido)).estado), `ronda ${ronda}`);
    assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]], `ronda ${ronda}`);
    await verificarConsistencia(trips.base, `ronda ${ronda}`);
  }
});

test('un inmediato y un programado que no se solapan se aceptan a la vez y los dos se asignan', async () => {
  const inmediato = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: inmediato.id, choferId: choferA.id });
  const programado = await sembrarProgramado(trips.base, { pasajeroId: pasajeroB.id, programadoPara: dentroDe(180) });
  await sembrarOferta(trips.base, { viajeId: programado.id, choferId: choferA.id });

  const respuestas = await Promise.all([aceptar(choferA, inmediato), aceptar(choferA, programado)]);

  assert.deepEqual(respuestas.map((r) => r.estado), [200, 200]);
  await verificarConsistencia(trips.base, 'no solapados');
});

test('un programado que se solapa con el inmediato que el chofer ya está haciendo se rechaza al aceptar', async () => {
  await sembrarViaje(trips.base, { pasajeroId: pasajeroA.id, choferId: choferA.id, hasta: 'en_curso' });
  const programado = await programadoParaYa({ pasajeroId: pasajeroB.id });
  await marcarBusquedaIniciada(programado);
  await sembrarOferta(trips.base, { viajeId: programado.id, choferId: choferA.id });

  const rechazo = await aceptar(choferA, programado);

  assert.deepEqual([rechazo.estado, rechazo.cuerpo.error.codigo], [409, 'CHOFER_OCUPADO']);
  assert.deepEqual(await datosDelViaje(programado), { estado: 'programado', chofer_id: null });
});
