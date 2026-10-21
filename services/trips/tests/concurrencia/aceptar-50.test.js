import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  comoChofer, crearCliente, levantarTrips, sembrarChoferes, sembrarOferta, sembrarViaje, tokenDe, USUARIOS,
} from '../ayudas.js';

const CHOFERES = 50;
const RONDAS = 3;
let trips;
let cliente;
let choferes;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
  await trips.reiniciar();
  choferes = await sembrarChoferes(trips.base, CHOFERES);
});

after(() => trips.cerrar());

test('50 choferes aceptan el mismo viaje a la vez: uno solo gana y los otros 49 reciben VIAJE_NO_DISPONIBLE', async () => {
  for (let ronda = 1; ronda <= RONDAS; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const viaje = await sembrarViaje(trips.base, { pasajeroId: USUARIOS.pasajeroA.id });
    await Promise.all(choferes.map((choferId, indice) => sembrarOferta(trips.base, { viajeId: viaje.id, choferId, orden: indice + 1 })));

    const respuestas = await Promise.all(
      choferes.map((choferId) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: comoChofer(choferId) })),
    );

    const ganadoras = respuestas.filter((respuesta) => respuesta.estado === 200);
    const perdedoras = respuestas.filter((respuesta) => respuesta.estado === 409 && respuesta.cuerpo.error.codigo === 'VIAJE_NO_DISPONIBLE');
    assert.equal(ganadoras.length, 1, `ronda ${ronda}: ${ganadoras.length} respuestas 200 para un solo viaje`);
    assert.equal(perdedoras.length, CHOFERES - 1, `ronda ${ronda}: ${perdedoras.length} respuestas VIAJE_NO_DISPONIBLE`);

    const ganador = choferes[respuestas.indexOf(ganadoras[0])];
    assert.equal(ganadoras[0].cuerpo.choferId, ganador);
    const { rows: [final] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
    assert.deepEqual(final, { estado: 'asignado', chofer_id: ganador }, `ronda ${ronda}`);
    const { rows: ofertas } = await trips.base.query('SELECT chofer_id, estado FROM ofertas');
    const aceptadas = ofertas.filter((oferta) => oferta.estado === 'aceptada');
    assert.deepEqual(aceptadas.map((oferta) => oferta.chofer_id), [ganador], `ronda ${ronda}: ofertas aceptadas`);
    assert.equal(ofertas.filter((oferta) => oferta.estado === 'cancelada').length, CHOFERES - 1, `ronda ${ronda}`);
    const { rows: avisos } = await trips.base.query('SELECT usuario_id, tipo FROM notificaciones');
    assert.deepEqual(avisos, [{ usuario_id: USUARIOS.pasajeroA.id, tipo: 'viaje_asignado' }], `ronda ${ronda}: avisos`);
  }
});

test('los 50 aceptan con su propia oferta y ningún chofer ajeno al viaje lo puede tomar', async () => {
  await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
  const viaje = await sembrarViaje(trips.base);
  const ofertados = choferes.slice(0, CHOFERES - 5);
  const ajenos = choferes.slice(CHOFERES - 5);
  await Promise.all(ofertados.map((choferId, indice) => sembrarOferta(trips.base, { viajeId: viaje.id, choferId, orden: indice + 1 })));

  const respuestas = await Promise.all([...ofertados, ...ajenos].map(
    (choferId) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe({ id: choferId, rol: 'chofer' }) }),
  ));

  assert.equal(respuestas.filter((respuesta) => respuesta.estado === 200).length, 1);
  const { rows: [{ chofer_id: asignado }] } = await trips.base.query('SELECT chofer_id FROM viajes WHERE id = $1', [viaje.id]);
  assert.ok(ofertados.includes(asignado));
  assert.ok(respuestas.every((respuesta) => respuesta.estado < 500));
});
