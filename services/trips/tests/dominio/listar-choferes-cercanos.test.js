import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUSQUEDA, CENTRO, prepararDominio, sembrarCandidato, sembrarChofer, sembrarViaje } from './preparar.js';

test('devuelve solo la posición de los choferes aptos, sin id ni datos del chofer', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1', { distancia: 1 });
  await sembrarCandidato(dominio, 'c2', { distancia: 2 });

  const { items, radioM } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(radioM, BUSQUEDA.radioM);
  assert.equal(items.length, 2);
  for (const item of items) assert.deepEqual(Object.keys(item).sort(), ['lat', 'lng']);
  assert.ok(Math.abs(items[0].lat - (CENTRO.lat + 0.001)) < 1e-9);
});

test('descarta a los no habilitados y a los que no se declararon disponibles', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'libre', { distancia: 1 });
  await sembrarCandidato(dominio, 'sin-habilitar', { distancia: 2, habilitado: false });
  await sembrarCandidato(dominio, 'no-disponible', { distancia: 3, disponible: false });

  const { items } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(items.length, 1);
});

test('descarta al chofer que ya tiene un viaje activo', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'libre', { distancia: 1 });
  await sembrarCandidato(dominio, 'ocupado', { distancia: 2 });
  await sembrarViaje(dominio, { choferId: 'ocupado', estado: 'en_curso' });

  const { items } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(items.length, 1);
});

test('descarta a los choferes de location que no existen en la base de trips', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'conocido', { distancia: 1 });
  dominio.ubicaciones.fijarPosicion('desconocido', { lat: CENTRO.lat + 0.002, lng: CENTRO.lng, actualizadoEn: dominio.reloj.ahora() });

  const { items } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(items.length, 1);
});

test('no incluye a los choferes fuera del radio de búsqueda', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'cerca', { distancia: 1 });
  await sembrarChofer(dominio, { id: 'lejos' });
  const lejos = await dominio.choferes.buscarPorId('lejos');
  lejos.disponible = true;
  await dominio.choferes.guardar(lejos);
  dominio.ubicaciones.fijarPosicion('lejos', { lat: CENTRO.lat + 0.2, lng: CENTRO.lng, actualizadoEn: dominio.reloj.ahora() });

  const { items } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(items.length, 1);
});

test('devuelve a lo sumo candidatosMax choferes', async () => {
  const dominio = prepararDominio();
  for (let i = 0; i < BUSQUEDA.candidatosMax + 5; i++) await sembrarCandidato(dominio, `c${i}`, { distancia: 1 });

  const { items } = await dominio.listarChoferesCercanos(CENTRO);

  assert.equal(items.length, BUSQUEDA.candidatosMax);
});

test('si location no responde la lista sale vacía en lugar de fallar', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1', { distancia: 1 });
  dominio.ubicaciones.caer();

  const { items, radioM } = await dominio.listarChoferesCercanos(CENTRO);

  assert.deepEqual(items, []);
  assert.equal(radioM, BUSQUEDA.radioM);
});

test('sin choferes cerca la lista sale vacía', async () => {
  const dominio = prepararDominio();

  assert.deepEqual((await dominio.listarChoferesCercanos(CENTRO)).items, []);
});
