import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarProgramado, tokenDe, USUARIOS, verificarConsistencia, viajesActivosPorChofer,
} from '../ayudas.js';

const { choferA, choferB, pasajeroA, pasajeroB } = USUARIOS;
const UN_MINUTO = 60_000;
const RONDAS = 10;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
});

after(() => trips.cerrar());

const dentroDe = (minutos) => new Date(Date.now() + minutos * UN_MINUTO);
const aceptar = (usuario, viaje) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(usuario) });

async function programadoOfrecidoA(choferes, { minutos, pasajeroId = pasajeroA.id }) {
  const viaje = await sembrarProgramado(trips.base, { pasajeroId, programadoPara: dentroDe(minutos) });
  for (const [indice, chofer] of choferes.entries()) {
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: chofer.id, orden: indice + 1 });
  }
  return viaje;
}

async function estadoYChofer(viaje) {
  const { rows: [fila] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
  return fila;
}

test('carrera (a): dos programados que se solapan se ofrecen al mismo chofer que los acepta a la vez; uno se asigna y el otro queda ofertable a otro chofer', async () => {
  for (let ronda = 0; ronda < RONDAS; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const primero = await programadoOfrecidoA([choferA, choferB], { minutos: 120 });
    const segundo = await programadoOfrecidoA([choferA, choferB], { minutos: 125, pasajeroId: pasajeroB.id });

    const respuestas = await Promise.all([aceptar(choferA, primero), aceptar(choferA, segundo)]);

    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 409], `ronda ${ronda}`);
    const rechazada = respuestas.find((r) => r.estado === 409);
    assert.equal(rechazada.cuerpo.error.codigo, 'CHOFER_OCUPADO', `ronda ${ronda}`);
    const [ganado, perdido] = respuestas[0].estado === 200 ? [primero, segundo] : [segundo, primero];
    assert.deepEqual(await estadoYChofer(ganado), { estado: 'asignado', chofer_id: choferA.id }, `ronda ${ronda}`);
    assert.deepEqual(await estadoYChofer(perdido), { estado: 'programado', chofer_id: null }, `ronda ${ronda}`);
    assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]], `ronda ${ronda}`);
    const { rows: ofertasDelPerdido } = await trips.base.query(
      'SELECT chofer_id, estado FROM ofertas WHERE viaje_id = $1 ORDER BY orden',
      [perdido.id],
    );
    assert.deepEqual(ofertasDelPerdido.map((o) => o.estado), ['pendiente', 'pendiente'], `ronda ${ronda}: la oferta rechazada no se consume`);

    const aOtroChofer = await aceptar(choferB, perdido);
    assert.equal(aOtroChofer.estado, 200, `ronda ${ronda}: el viaje que perdió queda ofertable a otro chofer`);
    assert.equal((await estadoYChofer(perdido)).chofer_id, choferB.id);
    await verificarConsistencia(trips.base, `ronda ${ronda}`);
  }
});

test('varios programados superpuestos aceptados a la vez por un mismo chofer: uno solo gana, el resto responde CHOFER_OCUPADO y ninguno da 500', async () => {
  const viajes = [];
  for (let i = 0; i < 8; i++) viajes.push(await programadoOfrecidoA([choferA], { minutos: 120 + i, pasajeroId: i % 2 ? pasajeroA.id : pasajeroB.id }));

  const respuestas = await Promise.all(viajes.map((viaje) => aceptar(choferA, viaje)));

  assert.equal(respuestas.filter((r) => r.estado === 200).length, 1);
  assert.equal(respuestas.filter((r) => r.estado === 409 && r.cuerpo.error.codigo === 'CHOFER_OCUPADO').length, 7);
  assert.ok(respuestas.every((r) => r.estado < 500));
  assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]]);
  await verificarConsistencia(trips.base, 'ocho programados');
});

test('programados que no se solapan se aceptan todos a la vez: no se rechaza de más', async () => {
  const viajes = [];
  for (const minutos of [120, 240, 360]) viajes.push(await programadoOfrecidoA([choferA], { minutos }));

  const respuestas = await Promise.all(viajes.map((viaje) => aceptar(choferA, viaje)));

  assert.deepEqual(respuestas.map((r) => r.estado), [200, 200, 200]);
  assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 3]]);
  await verificarConsistencia(trips.base, 'tres separados');
});

test('por la API: aceptar un segundo programado que se solapa con uno ya asignado se rechaza y no cambia nada', async () => {
  const primero = await programadoOfrecidoA([choferA], { minutos: 120 });
  const segundo = await programadoOfrecidoA([choferA], { minutos: 124, pasajeroId: pasajeroB.id });
  assert.equal((await aceptar(choferA, primero)).estado, 200);

  const rechazo = await aceptar(choferA, segundo);

  assert.deepEqual([rechazo.estado, rechazo.cuerpo.error.codigo], [409, 'CHOFER_OCUPADO']);
  assert.deepEqual(await estadoYChofer(segundo), { estado: 'programado', chofer_id: null });
  await verificarConsistencia(trips.base, 'rechazo por la API');
});

test('la base lo impide aunque el dominio no lo verificara: dos asignaciones solapadas escritas a la vez, una falla con la restricción EXCLUDE', async () => {
  const primero = await sembrarProgramado(trips.base, { programadoPara: dentroDe(120) });
  const segundo = await sembrarProgramado(trips.base, { pasajeroId: pasajeroB.id, programadoPara: dentroDe(125) });
  const asignar = (viaje) => trips.base.query(
    `UPDATE viajes SET chofer_id = $2, estado = 'asignado', ventana = tstzrange($3::timestamptz, $4::timestamptz), asignado_en = now() WHERE id = $1`,
    [viaje.id, choferA.id, dentroDe(110), dentroDe(140)],
  );

  const resultados = await Promise.allSettled([asignar(primero), asignar(segundo)]);

  assert.deepEqual(resultados.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(resultados.find((r) => r.status === 'rejected').reason.code, '23P01');
});
