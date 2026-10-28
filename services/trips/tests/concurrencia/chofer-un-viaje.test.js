import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, viajesActivosPorChofer, USUARIOS,
} from '../ayudas.js';

const { choferA } = USUARIOS;
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
});

after(() => trips.cerrar());

async function ofertarViajes(cantidad) {
  const viajes = [];
  for (let i = 0; i < cantidad; i++) {
    const viaje = await sembrarViaje(trips.base);
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
    viajes.push(viaje);
  }
  return viajes;
}

async function estadosDeLosViajes() {
  const { rows } = await trips.base.query('SELECT estado, chofer_id FROM viajes');
  return rows;
}

test('un chofer con dos viajes ofertados los acepta a la vez: toma uno solo y el otro responde CHOFER_OCUPADO', async () => {
  const token = tokenDe(choferA);

  for (let ronda = 0; ronda < 10; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const viajes = await ofertarViajes(2);

    const respuestas = await Promise.all(viajes.map((viaje) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token })));

    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 409], `ronda ${ronda}`);
    assert.equal(respuestas.find((r) => r.estado === 409).cuerpo.error.codigo, 'CHOFER_OCUPADO');
    const estados = (await estadosDeLosViajes()).map((viaje) => viaje.estado).sort();
    assert.deepEqual(estados, ['asignado', 'solicitado'], `ronda ${ronda}`);
    assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]], `ronda ${ronda}`);
    const { rows: ofertas } = await trips.base.query('SELECT estado FROM ofertas ORDER BY estado');
    assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['aceptada', 'pendiente'], `ronda ${ronda}: la oferta rechazada sigue pendiente`);
  }
});

test('un chofer con cinco viajes ofertados los acepta a la vez: uno gana y cuatro responden CHOFER_OCUPADO', async () => {
  const viajes = await ofertarViajes(5);

  const respuestas = await Promise.all(viajes.map((viaje) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) })));

  assert.equal(respuestas.filter((r) => r.estado === 200).length, 1);
  assert.equal(respuestas.filter((r) => r.estado === 409 && r.cuerpo.error.codigo === 'CHOFER_OCUPADO').length, 4);
  assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]]);
  assert.equal((await estadosDeLosViajes()).filter((viaje) => viaje.estado === 'solicitado').length, 4);
});

test('un chofer con un viaje activo no puede aceptar otro, sea asignado, en camino o en curso', async () => {
  for (const hasta of ['asignado', 'chofer_en_camino', 'en_curso']) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    await sembrarViaje(trips.base, { choferId: choferA.id, hasta });
    const [ofertado] = await ofertarViajes(1);

    const respuesta = await cliente.pedir('POST', `/viajes/${ofertado.id}/aceptar`, { token: tokenDe(choferA) });

    assert.equal(respuesta.estado, 409, hasta);
    assert.equal(respuesta.cuerpo.error.codigo, 'CHOFER_OCUPADO', hasta);
    assert.equal((await estadosDeLosViajes()).filter((viaje) => viaje.estado === 'solicitado').length, 1, hasta);
    assert.deepEqual([...(await viajesActivosPorChofer(trips.base))], [[choferA.id, 1]], hasta);
  }
});

test('mientras acepta un viaje, el mismo chofer se pone no disponible y otro pasajero cancela, sin errores', async () => {
  const [primero, segundo] = await ofertarViajes(2);

  const respuestas = await Promise.all([
    cliente.pedir('POST', `/viajes/${primero.id}/aceptar`, { token: tokenDe(choferA) }),
    cliente.pedir('POST', `/viajes/${segundo.id}/aceptar`, { token: tokenDe(choferA) }),
    cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: tokenDe(choferA), cuerpo: { disponible: false } }),
    cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: tokenDe(choferA), cuerpo: { disponible: true } }),
    cliente.pedir('POST', `/viajes/${segundo.id}/cancelar`, { token: tokenDe(USUARIOS.pasajeroA), cuerpo: {} }),
  ]);

  assert.ok(respuestas.every((respuesta) => respuesta.estado < 500), JSON.stringify(respuestas.map((r) => r.estado)));
  const activos = await viajesActivosPorChofer(trips.base);
  assert.ok((activos.get(choferA.id) ?? 0) <= 1);
});
