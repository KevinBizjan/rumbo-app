import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MARGEN_MIN, OTRO_CHOFER, PASAJERO, PROGRAMACION, prepararDominio, sembrarCandidato, sembrarChofer, sembrarOferta, sembrarProgramado, sembrarViaje,
} from './preparar.js';

const UN_MINUTO = 60_000;
const chofer = (id) => ({ id, rol: 'chofer' });
const DURACION_MIN = 216 / 60;
const estado = async (dominio, viajeId) => (await dominio.viajes.buscarPorId(viajeId)).estado;

async function programadoOfrecido(dominio, choferId, opciones) {
  await sembrarChofer(dominio, { id: choferId });
  const viaje = await sembrarProgramado(dominio, opciones);
  await sembrarOferta(dominio, viaje, choferId);
  return viaje;
}

test('el chofer que acepta un programado lo toma con una ventana alrededor de la hora pedida', async () => {
  const dominio = prepararDominio();
  const viaje = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });

  const asignado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.equal(asignado.estado, 'asignado');
  assert.equal(asignado.choferId, 'c1');
  assert.equal(asignado.ventana.inicio.getTime(), viaje.programadoPara.getTime() - MARGEN_MIN * UN_MINUTO);
  assert.equal(asignado.ventana.fin.getTime(), viaje.programadoPara.getTime() + 216 * 1000 + MARGEN_MIN * UN_MINUTO);
  assert.deepEqual(dominio.notificador.avisos.map((aviso) => [aviso.usuarioId, aviso.tipo]), [[PASAJERO.id, 'viaje_asignado']]);
});

test('un chofer con un viaje inmediato en curso acepta un programado que empieza después de que termine', async () => {
  const dominio = prepararDominio();
  await sembrarViaje(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', estado: 'en_curso' });
  const viaje = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });

  const asignado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.equal(asignado.estado, 'asignado');
});

test('un chofer con un viaje inmediato en curso no puede aceptar un programado que se solapa con ese viaje', async () => {
  const dominio = prepararDominio();
  await sembrarViaje(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', estado: 'en_curso' });
  const viaje = await programadoOfrecido(dominio, 'c1', { minutosHasta: 5 });

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'CHOFER_OCUPADO' });

  assert.equal(await estado(dominio, viaje.id), 'programado');
});

test('un chofer con un programado asignado no puede aceptar un viaje inmediato que se solapa con él', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: 'c1' });
  await sembrarProgramado(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', minutosHasta: 5, estado: 'asignado' });
  const inmediato = await sembrarViaje(dominio);
  await sembrarOferta(dominio, inmediato, 'c1');

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: inmediato.id }), { codigo: 'CHOFER_OCUPADO' });

  assert.equal(await estado(dominio, inmediato.id), 'solicitado');
});

test('un chofer con un programado asignado para más tarde sí puede aceptar un viaje inmediato', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { id: 'c1' });
  await sembrarProgramado(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', minutosHasta: 120, estado: 'asignado' });
  const inmediato = await sembrarViaje(dominio);
  await sembrarOferta(dominio, inmediato, 'c1');

  const asignado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: inmediato.id });

  assert.equal(asignado.estado, 'asignado');
});

test('dos programados que se solapan: el chofer toma el primero y el segundo queda ofertable a otro chofer', async () => {
  const dominio = prepararDominio();
  const primero = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });
  const segundo = await programadoOfrecido(dominio, 'c1', { pasajeroId: 'pasajero-2', minutosHasta: 125 });
  await sembrarChofer(dominio, { id: OTRO_CHOFER.id });
  await sembrarOferta(dominio, segundo, OTRO_CHOFER.id, { orden: 2 });

  await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: primero.id });
  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: segundo.id }), { codigo: 'CHOFER_OCUPADO' });

  assert.equal(await estado(dominio, segundo.id), 'programado');
  const tomado = await dominio.aceptarOferta({ usuario: OTRO_CHOFER, viajeId: segundo.id });
  assert.equal(tomado.choferId, OTRO_CHOFER.id);
});

test('dos programados contiguos, uno que empieza justo cuando termina el otro, no se solapan', async () => {
  const dominio = prepararDominio();
  const duracionVentana = DURACION_MIN + 2 * (MARGEN_MIN);
  const primero = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });
  const segundo = await programadoOfrecido(dominio, 'c1', { pasajeroId: 'pasajero-2', minutosHasta: 120 + duracionVentana });

  const a = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: primero.id });
  const b = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: segundo.id });

  assert.equal(a.ventana.fin.getTime(), b.ventana.inicio.getTime());
  assert.deepEqual([a.estado, b.estado], ['asignado', 'asignado']);
});

test('al cancelar el programado asignado, el chofer queda libre para otro que se solapaba', async () => {
  const dominio = prepararDominio();
  const primero = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });
  const segundo = await programadoOfrecido(dominio, 'c1', { pasajeroId: 'pasajero-2', minutosHasta: 125 });
  await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: primero.id });
  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: segundo.id }), { codigo: 'CHOFER_OCUPADO' });

  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: primero.id });
  const tomado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: segundo.id });

  assert.equal(tomado.estado, 'asignado');
});

test('cancelar un programado todavía sin chofer cancela sus ofertas abiertas', async () => {
  const dominio = prepararDominio();
  const viaje = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });

  const cancelado = await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.equal(cancelado.estado, 'cancelado_pasajero');
  assert.deepEqual((await dominio.ofertas.listarDelViaje(viaje.id)).map((oferta) => oferta.estado), ['cancelada']);
  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'VIAJE_NO_DISPONIBLE' });
});

test('el chofer de un programado solo puede salir desde inicioAnticipacionMin antes de la hora pedida', async () => {
  const dominio = prepararDominio();
  const viaje = await programadoOfrecido(dominio, 'c1', { minutosHasta: 120 });
  await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  await assert.rejects(dominio.marcarEnCamino({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });
  assert.equal(await estado(dominio, viaje.id), 'asignado');

  dominio.reloj.avanzar((120 - PROGRAMACION.inicioAnticipacionMin - 1) * UN_MINUTO);
  await assert.rejects(dominio.marcarEnCamino({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });

  dominio.reloj.avanzar(UN_MINUTO);
  const enCamino = await dominio.marcarEnCamino({ usuario: chofer('c1'), viajeId: viaje.id });
  assert.equal(enCamino.estado, 'chofer_en_camino');
});

test('un chofer no disponible o lejos no recibe el programado: la búsqueda lo descarta y no llega a la oferta', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarCandidato(dominio, 'c1', { disponible: false });
  dominio.reloj.avanzar((120 - PROGRAMACION.antelacionMin) * UN_MINUTO);

  await dominio.iniciarBusquedaProgramados();

  assert.equal(await estado(dominio, viaje.id), 'sin_choferes_disponibles');
});
