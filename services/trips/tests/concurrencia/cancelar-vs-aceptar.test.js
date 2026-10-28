import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, viajesActivosPorChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, choferA, choferB } = USUARIOS;
const RONDAS = 40;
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

async function leerFinal(viajeId) {
  const { rows: [viaje] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viajeId]);
  const { rows: ofertas } = await trips.base.query('SELECT chofer_id, estado FROM ofertas WHERE viaje_id = $1 ORDER BY orden', [viajeId]);
  const { rows: avisos } = await trips.base.query('SELECT usuario_id, tipo FROM notificaciones WHERE viaje_id = $1', [viajeId]);
  return { viaje, ofertas, avisos };
}

test('cancelar y aceptar a la vez terminan siempre en uno de los dos resultados definidos', async () => {
  const pasajero = tokenDe(pasajeroA);
  const chofer = tokenDe(choferA);
  const resultados = { A: 0, B: 0 };

  for (let ronda = 0; ronda < RONDAS; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const viaje = await sembrarViaje(trips.base, { pasajeroId: pasajeroA.id });
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id, orden: 2 });
    const cancelar = () => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {} });
    const aceptar = () => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: chofer });

    const [cancelacion, aceptacion] = ronda % 2 === 0
      ? await Promise.all([cancelar(), aceptar()])
      : (await Promise.all([aceptar(), cancelar()])).reverse();

    const { viaje: final, ofertas, avisos } = await leerFinal(viaje.id);
    assert.equal(cancelacion.estado, 200, `ronda ${ronda}: la cancelación siempre se cumple`);
    assert.equal(final.estado, 'cancelado_pasajero', `ronda ${ronda}: nunca queda asignado`);
    assert.ok(ofertas.every((oferta) => ['cancelada', 'aceptada'].includes(oferta.estado)), `ronda ${ronda}: ofertas ${JSON.stringify(ofertas)}`);

    if (aceptacion.estado === 409) {
      resultados.A++;
      assert.equal(aceptacion.cuerpo.error.codigo, 'VIAJE_NO_DISPONIBLE', `ronda ${ronda}`);
      assert.equal(final.chofer_id, null, `ronda ${ronda}: resultado A sin chofer`);
      assert.ok(ofertas.every((oferta) => oferta.estado === 'cancelada'), `ronda ${ronda}: resultado A`);
      assert.deepEqual(avisos, [], `ronda ${ronda}: resultado A no avisa a nadie`);
    } else {
      resultados.B++;
      assert.equal(aceptacion.estado, 200, `ronda ${ronda}: aceptación ${aceptacion.estado}`);
      assert.equal(final.chofer_id, choferA.id, `ronda ${ronda}: resultado B conserva al chofer como historia`);
      assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['aceptada', 'cancelada'], `ronda ${ronda}: resultado B`);
      assert.ok(avisos.some((aviso) => aviso.usuario_id === choferA.id && aviso.tipo === 'viaje_cancelado'), `ronda ${ronda}: avisa al chofer`);
    }
    assert.equal((await viajesActivosPorChofer(trips.base)).size, 0, `ronda ${ronda}: ningún chofer queda con un viaje activo`);
  }

  assert.equal(resultados.A + resultados.B, RONDAS);
});

test('la cancelación del chofer asignado y la del pasajero a la vez dejan el viaje cancelado una sola vez', async () => {
  const viaje = await sembrarViaje(trips.base, { pasajeroId: pasajeroA.id, choferId: choferA.id, hasta: 'asignado' });

  const [delPasajero, delChofer] = await Promise.all([
    cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} }),
    cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(choferA), cuerpo: { motivo: 'Se me pinchó una goma' } }),
  ]);

  assert.deepEqual([delPasajero.estado, delChofer.estado].sort(), [200, 409]);
  const { viaje: final, avisos } = await leerFinal(viaje.id);
  assert.ok(['cancelado_pasajero', 'cancelado_chofer'].includes(final.estado));
  assert.equal(avisos.length, 1);
});
