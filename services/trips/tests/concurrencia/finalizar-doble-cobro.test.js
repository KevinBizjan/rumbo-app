import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearCobroMemoria } from '../../src/infra/memoria/cobro-memoria.js';
import { crearCliente, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, choferA } = USUARIOS;
const PEDIDOS_SIMULTANEOS = 10;
let trips;
let cliente;
let pasarela;

before(async () => {
  pasarela = crearCobroMemoria();
  trips = await levantarTrips({ externos: { pasarela, ubicaciones: crearClienteUbicacionesMemoria() } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  pasarela.cobros.length = 0;
  await sembrarChofer(trips.base, { id: choferA.id });
});

after(() => trips.cerrar());

test('diez finalizaciones simultáneas: una cobra, las demás responden 409 y queda un solo cobro', async () => {
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const token = tokenDe(choferA);

  const respuestas = await Promise.all(
    Array.from({ length: PEDIDOS_SIMULTANEOS }, () => cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token })),
  );

  const estados = respuestas.map((respuesta) => respuesta.estado);
  assert.equal(estados.filter((estado) => estado === 200).length, 1);
  assert.equal(estados.filter((estado) => estado === 409).length, PEDIDOS_SIMULTANEOS - 1);
  assert.ok(respuestas.filter((r) => r.estado === 409).every((r) => r.cuerpo.error.codigo === 'TRANSICION_INVALIDA'));
  const { rows: cobros } = await trips.base.query('SELECT viaje_id FROM cobros');
  assert.deepEqual(cobros.map((fila) => fila.viaje_id), [viaje.id]);
  assert.equal(pasarela.cobros.length, 1);
  const { rows: [{ estado }] } = await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viaje.id]);
  assert.equal(estado, 'finalizado');
});

test('cancelar y marcar en camino a la vez: el viaje termina cancelado y el chofer queda libre', async () => {
  const pasajero = tokenDe(pasajeroA);
  const chofer = tokenDe(choferA);

  for (let ronda = 0; ronda < 20; ronda++) {
    await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
    const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });

    const [cancelacion, enCamino] = await Promise.all([
      cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {} }),
      cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: chofer }),
    ]);

    assert.equal(cancelacion.estado, 200, `ronda ${ronda}`);
    assert.ok([200, 409].includes(enCamino.estado), `ronda ${ronda}: en camino ${enCamino.estado}`);
    const { rows: [final] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
    assert.equal(final.estado, 'cancelado_pasajero', `ronda ${ronda}`);
    assert.equal(final.chofer_id, choferA.id);
    const { rows: activos } = await trips.base.query(
      "SELECT id FROM viajes WHERE chofer_id = $1 AND estado IN ('asignado', 'chofer_en_camino', 'en_curso')",
      [choferA.id],
    );
    assert.deepEqual(activos, [], `ronda ${ronda}`);
  }
});
