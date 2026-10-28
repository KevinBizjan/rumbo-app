import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Viaje } from '../../src/dominio/viaje.js';
import { AHORA, BUSQUEDA, CENTRO, CERCA, MARGEN_MIN, prepararDominio, sembrarCandidato, sembrarViaje } from './preparar.js';

function viajeNuevo() {
  return Viaje.solicitar({
    pasajeroId: 'pasajero-1',
    origen: CENTRO,
    destino: CERCA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    ahora: AHORA,
  });
}

function buscar(dominio) {
  const viaje = viajeNuevo();
  return dominio.iniciarBusqueda({ viaje, ahora: AHORA }).then((ofertas) => ({ viaje, ofertas }));
}

async function sembrarProgramado(dominio, choferId, inicio) {
  const viaje = viajeNuevo();
  viaje.estado = 'programado';
  viaje.programadoPara = inicio;
  viaje.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: MARGEN_MIN, ahora: AHORA });
  return dominio.viajes.crear(viaje);
}

test('crea las ofertas en el orden de cercanía que devuelve location, por oleadas', async () => {
  const dominio = prepararDominio();
  for (const [id, distancia] of [['c1', 5], ['c2', 1], ['c3', 4], ['c4', 2], ['c5', 3]]) {
    await sembrarCandidato(dominio, id, { distancia });
  }

  const { viaje, ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => [o.choferId, o.orden, o.oleada, o.estado]), [
    ['c2', 1, 1, 'pendiente'], ['c4', 2, 1, 'pendiente'], ['c5', 3, 1, 'pendiente'],
    ['c3', 4, 2, 'en_espera'], ['c1', 5, 2, 'en_espera'],
  ]);
  assert.ok(ofertas.every((o) => o.viajeId === viaje.id));
  assert.equal(ofertas[0].venceEn.getTime(), AHORA.getTime() + BUSQUEDA.ofertaTtlS * 1000);
});

test('descarta a los choferes no habilitados y a los que no se declararon disponibles', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'libre', { distancia: 1 });
  await sembrarCandidato(dominio, 'sin-habilitar', { distancia: 2, habilitado: false });
  await sembrarCandidato(dominio, 'no-disponible', { distancia: 3, disponible: false });

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['libre']);
});

test('descarta a los choferes de location que no existen en la base de trips', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'conocido', { distancia: 2 });
  dominio.ubicaciones.fijarPosicion('desconocido', { lat: CENTRO.lat + 0.001, lng: CENTRO.lng, actualizadoEn: AHORA });

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['conocido']);
});

test('descarta al chofer con un viaje activo ahora, sea asignado, en camino o en curso', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'libre', { distancia: 1 });
  for (const [indice, estado] of ['asignado', 'chofer_en_camino', 'en_curso'].entries()) {
    const id = `ocupado-${estado}`;
    await sembrarCandidato(dominio, id, { distancia: 2 + indice });
    await sembrarViaje(dominio, { choferId: id, estado });
  }

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['libre']);
});

test('un viaje programado solo descarta al chofer si su ventana se solapa con la de este viaje', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'programado-cerca', { distancia: 1 });
  await sembrarCandidato(dominio, 'programado-lejos', { distancia: 2 });
  await sembrarProgramado(dominio, 'programado-cerca', new Date('2026-10-01T12:05:00.000Z'));
  await sembrarProgramado(dominio, 'programado-lejos', new Date('2026-10-01T18:00:00.000Z'));

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['programado-lejos']);
});

test('un chofer con un viaje ya terminado vuelve a ser candidato', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const previo = await sembrarViaje(dominio, { choferId: 'c1', estado: 'asignado' });
  await dominio.cancelarViaje({ usuario: { id: previo.pasajeroId, rol: 'pasajero' }, viajeId: previo.id });

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['c1']);
});

test('pide a location como mucho CANDIDATOS_MAX candidatos', async () => {
  const dominio = prepararDominio({ busqueda: { ...BUSQUEDA, candidatosMax: 2 } });
  for (let distancia = 1; distancia <= 3; distancia++) await sembrarCandidato(dominio, `c${distancia}`, { distancia });

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['c1', 'c2']);
});

test('busca solo dentro de RADIO_BUSQUEDA_M', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'cerca', { distancia: 1 });
  await sembrarCandidato(dominio, 'lejano', { distancia: 100 });

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas.map((o) => o.choferId), ['cerca']);
});

test('sin candidatos no hay ofertas', async () => {
  const dominio = prepararDominio();

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas, []);
});

test('si location no responde no hay ofertas: falla cerrado', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  dominio.ubicaciones.caer();

  const { ofertas } = await buscar(dominio);

  assert.deepEqual(ofertas, []);
});

test('buscar no escribe nada: las ofertas las inserta quien llama, junto con el viaje', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');

  await buscar(dominio);

  assert.equal(dominio.tablas.ofertas.size, 0);
  assert.equal(dominio.tablas.viajes.size, 0);
});
