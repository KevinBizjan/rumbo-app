import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import {
  CENTRO, CERCA, crearCliente, levantarTrips, sembrarChofer, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, operador, admin } = USUARIOS;
const UN_MINUTO = 60_000;
const ubicaciones = crearClienteUbicacionesMemoria();
const reloj = crearRelojManual(new Date());
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones, reloj } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

const en = (minutos) => new Date(reloj.ahora().getTime() + minutos * UN_MINUTO);
const agendar = (cuerpo, opciones = {}) => cliente.pedir('POST', '/viajes/programados', { token: tokenDe(pasajeroA), cuerpo, ...opciones });
const datos = (minutos = 120) => ({ origen: CENTRO, destino: CERCA, programadoPara: en(minutos).toISOString() });

async function estadoDelViaje(id) {
  const { rows: [fila] } = await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [id]);
  return fila.estado;
}

test('una hora fuera de rango responde 422 PROGRAMACION_INVALIDA y no crea nada', async () => {
  const minimo = trips.config.programacion.minAnticipacionMin;
  const horas = [en(-30), en(minimo - 1), en(31 * 24 * 60)];

  for (const hora of horas) {
    const respuesta = await agendar({ ...datos(), programadoPara: hora.toISOString() });
    assert.equal(respuesta.estado, 422, hora.toISOString());
    assert.equal(respuesta.cuerpo.error.codigo, 'PROGRAMACION_INVALIDA');
  }
  const { rows: [{ cantidad }] } = await trips.base.query('SELECT count(*)::int AS cantidad FROM viajes');
  assert.equal(cantidad, 0);
});

test('un cuerpo mal formado, con campos de más o con una hora que no es ISO responde 400', async () => {
  const cuerpos = [
    {},
    { origen: CENTRO, destino: CERCA },
    { ...datos(), programadoPara: 'mañana a la tarde' },
    { ...datos(), programadoPara: 1_900_000_000_000 },
    { ...datos(), programadoPara: null },
    { ...datos(), programadoPara: '2026-13-45T25:00:00Z' },
    { ...datos(), choferId: choferA.id },
    { ...datos(), pasajeroId: pasajeroB.id },
    { ...datos(), estado: 'asignado' },
  ];

  for (const cuerpo of cuerpos) {
    const respuesta = await agendar(cuerpo);
    assert.equal(respuesta.estado, 400, JSON.stringify(cuerpo));
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
  }
});

test('__proto__ en el cuerpo se rechaza y no contamina Object.prototype', async () => {
  const respuesta = await agendar(`{ "origen": ${JSON.stringify(CENTRO)}, "destino": ${JSON.stringify(CERCA)}, "programadoPara": "${en(180).toISOString()}", "__proto__": { "polluted": true } }`);

  assert.equal(respuesta.estado, 400);
  assert.equal({}.polluted, undefined);
});

test('solo el pasajero agenda: los demás roles reciben 403 y sin token 401', async () => {
  for (const usuario of [choferA, operador, admin]) {
    const respuesta = await cliente.pedir('POST', '/viajes/programados', { token: tokenDe(usuario), cuerpo: datos() });
    assert.equal(respuesta.estado, 403, usuario.rol);
  }
  assert.equal((await cliente.pedir('POST', '/viajes/programados', { cuerpo: datos() })).estado, 401);
});

test('el programado de otro pasajero no se ve ni se cancela: 404 igual que uno inexistente', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));

  const ver = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token: tokenDe(pasajeroB) });
  const cancelar = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroB), cuerpo: {} });

  assert.equal(ver.estado, 404);
  assert.equal(cancelar.estado, 404);
  assert.equal(await estadoDelViaje(viaje.id), 'programado');
});
