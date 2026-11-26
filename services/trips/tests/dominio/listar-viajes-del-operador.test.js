import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTRO, CHOFER, OTRO_CHOFER, prepararDominio, sembrarChofer, sembrarViaje } from './preparar.js';

const posicionEn = (dominio) => ({ lat: CENTRO.lat + 0.002, lng: CENTRO.lng, actualizadoEn: dominio.reloj.ahora() });

test('un viaje sin chofer todavía trae chofer y posición en null', async () => {
  const dominio = prepararDominio();
  await sembrarViaje(dominio, { estado: 'solicitado' });

  const [item] = await dominio.listarViajesDelOperador();

  assert.equal(item.chofer, null);
  assert.equal(item.posicion, null);
});

test('un viaje con chofer asignado trae su perfil y su posición vigente', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await sembrarViaje(dominio, { choferId: CHOFER.id, estado: 'en_curso' });
  dominio.ubicaciones.fijarPosicion(CHOFER.id, posicionEn(dominio));

  const [item] = await dominio.listarViajesDelOperador();

  assert.equal(item.chofer.usuarioId, CHOFER.id);
  assert.equal(item.chofer.nombre, 'Ana');
  assert.equal(item.posicion.lat, CENTRO.lat + 0.002);
});

test('cada viaje trae la posición de su propio chofer y no la de otro', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await sembrarChofer(dominio, { id: OTRO_CHOFER.id });
  const primero = await sembrarViaje(dominio, { choferId: CHOFER.id, estado: 'asignado' });
  const segundo = await sembrarViaje(dominio, { choferId: OTRO_CHOFER.id, estado: 'asignado' });
  dominio.ubicaciones.fijarPosicion(CHOFER.id, { ...posicionEn(dominio), lat: CENTRO.lat + 0.001 });
  dominio.ubicaciones.fijarPosicion(OTRO_CHOFER.id, { ...posicionEn(dominio), lat: CENTRO.lat + 0.005 });

  const items = await dominio.listarViajesDelOperador();

  const delPrimero = items.find((item) => item.viaje.id === primero.id);
  const delSegundo = items.find((item) => item.viaje.id === segundo.id);
  assert.equal(delPrimero.posicion.lat, CENTRO.lat + 0.001);
  assert.equal(delSegundo.posicion.lat, CENTRO.lat + 0.005);
});

test('si location no responde el chofer viene sin posición en lugar de fallar', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await sembrarViaje(dominio, { choferId: CHOFER.id, estado: 'en_curso' });
  dominio.ubicaciones.fijarPosicion(CHOFER.id, posicionEn(dominio));
  dominio.ubicaciones.caer();

  const [item] = await dominio.listarViajesDelOperador();

  assert.equal(item.chofer.usuarioId, CHOFER.id);
  assert.equal(item.posicion, null);
});

test('filtra por estado igual que la lista de viajes en curso', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: CHOFER.id });
  await sembrarViaje(dominio, { estado: 'solicitado' });
  const enCurso = await sembrarViaje(dominio, { choferId: CHOFER.id, estado: 'en_curso' });

  const items = await dominio.listarViajesDelOperador({ estado: 'en_curso' });

  assert.deepEqual(items.map((item) => item.viaje.id), [enCurso.id]);
});
