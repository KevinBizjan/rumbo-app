import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BUSQUEDA, CHOFER, OTRO_CHOFER, PASAJERO, PROGRAMACION, prepararDominio, sembrarCandidato, sembrarProgramado, sembrarViaje,
} from './preparar.js';

const UN_MINUTO = 60_000;
const avanzarMinutos = (dominio, minutos) => dominio.reloj.avanzar(minutos * UN_MINUTO);
const estadosDeOfertas = async (dominio, viajeId) => (await dominio.ofertas.listarDelViaje(viajeId)).map((o) => [o.choferId, o.estado]);

test('antes de la hora de búsqueda no hace nada: ni ofertas ni cambios en el viaje', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarCandidato(dominio, CHOFER.id);

  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin - 1);
  const procesados = await dominio.iniciarBusquedaProgramados();

  assert.equal(procesados, 0);
  assert.deepEqual(await dominio.ofertas.listarDelViaje(viaje.id), []);
  assert.deepEqual(await dominio.viajes.buscarPorId(viaje.id), viaje);
});

test('a la hora de búsqueda ofrece el viaje por oleadas y marca la búsqueda, sin asignarlo', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  for (const [indice, id] of ['c1', 'c2', 'c3', 'c4'].entries()) await sembrarCandidato(dominio, id, { distancia: indice + 1 });

  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);
  const procesados = await dominio.iniciarBusquedaProgramados();

  const guardado = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(procesados, 1);
  assert.equal(guardado.estado, 'programado');
  assert.equal(guardado.busquedaIniciadaEn.getTime(), dominio.reloj.ahora().getTime());
  assert.equal(BUSQUEDA.oleadaTamano, 3);
  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [
    ['c1', 'pendiente'], ['c2', 'pendiente'], ['c3', 'pendiente'], ['c4', 'en_espera'],
  ]);
  const [primera] = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.equal(primera.venceEn.getTime(), dominio.reloj.ahora().getTime() + BUSQUEDA.ofertaTtlS * 1000);
});

test('no repite la búsqueda de un viaje que ya la inició', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarCandidato(dominio, CHOFER.id);
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);
  await dominio.iniciarBusquedaProgramados();

  const segundoCiclo = await dominio.iniciarBusquedaProgramados();

  assert.equal(segundoCiclo, 0);
  assert.equal((await dominio.ofertas.listarDelViaje(viaje.id)).length, 1);
});

test('sin candidatos el viaje pasa a sin_choferes_disponibles y se avisa al pasajero con la antelación configurada', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);

  await dominio.iniciarBusquedaProgramados();

  const guardado = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(guardado.estado, 'sin_choferes_disponibles');
  assert.deepEqual(dominio.notificador.avisos, [{
    usuarioId: PASAJERO.id,
    viajeId: viaje.id,
    tipo: 'sin_choferes_disponibles',
    mensaje: 'No encontramos un chofer disponible para tu viaje programado',
  }]);
  const antelacionMs = viaje.programadoPara.getTime() - dominio.reloj.ahora().getTime();
  assert.ok(antelacionMs >= PROGRAMACION.antelacionMin * UN_MINUTO, 'el pasajero se entera con tiempo, no en el momento');
  assert.deepEqual(dominio.eventos.publicados.map(({ evento }) => evento.datos.estado), ['sin_choferes_disponibles']);
});

test('si location no responde falla cerrado: sin candidatos y aviso, nunca una oferta a ciegas', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarCandidato(dominio, CHOFER.id);
  dominio.ubicaciones.caer();
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);

  await dominio.iniciarBusquedaProgramados();

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'sin_choferes_disponibles');
  assert.deepEqual(await dominio.ofertas.listarDelViaje(viaje.id), []);
});

test('excluye a los choferes con otro viaje cuya ventana se solapa con la del programado', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  const solapado = await sembrarProgramado(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', minutosHasta: 125, estado: 'asignado' });
  await sembrarCandidato(dominio, 'c1', { distancia: 1 });
  await sembrarCandidato(dominio, 'c2', { distancia: 2 });
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);

  await dominio.iniciarBusquedaProgramados();

  assert.equal(solapado.choferId, 'c1');
  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [['c2', 'pendiente']]);
});

test('no excluye a un chofer cuyo otro viaje termina antes de que empiece el programado', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarProgramado(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', minutosHasta: 30, estado: 'asignado' });
  await sembrarCandidato(dominio, 'c1');
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);

  await dominio.iniciarBusquedaProgramados();

  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
});

test('un chofer con un viaje inmediato en curso puede recibir un programado que empieza cuando ese viaje ya terminó', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarViaje(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', estado: 'en_curso' });
  await sembrarCandidato(dominio, 'c1');
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);

  await dominio.iniciarBusquedaProgramados();

  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
});

test('un chofer con un viaje inmediato en curso no recibe un programado que se solapa con ese viaje', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 5 });
  await sembrarViaje(dominio, { pasajeroId: 'pasajero-2', choferId: 'c1', estado: 'en_curso' });
  await sembrarCandidato(dominio, 'c1');
  await sembrarCandidato(dominio, 'c2');

  await dominio.iniciarBusquedaProgramados();

  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [['c2', 'pendiente']]);
});

test('un viaje cancelado antes de su hora de búsqueda no se busca', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  await sembrarCandidato(dominio, CHOFER.id);
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });
  avanzarMinutos(dominio, 120);

  const procesados = await dominio.iniciarBusquedaProgramados();

  assert.equal(procesados, 0);
  assert.deepEqual(await dominio.ofertas.listarDelViaje(viaje.id), []);
});

test('procesa varios programados vencidos en un mismo ciclo, cada uno con sus ofertas', async () => {
  const dominio = prepararDominio();
  const primero = await sembrarProgramado(dominio, { minutosHasta: 120 });
  const segundo = await sembrarProgramado(dominio, { pasajeroId: 'pasajero-2', minutosHasta: 130 });
  await sembrarCandidato(dominio, CHOFER.id);
  await sembrarCandidato(dominio, OTRO_CHOFER.id);
  avanzarMinutos(dominio, 130);

  const procesados = await dominio.iniciarBusquedaProgramados();

  assert.equal(procesados, 2);
  for (const viaje of [primero, segundo]) assert.equal((await dominio.ofertas.listarDelViaje(viaje.id)).length, 2);
});

test('la oferta de un programado que nadie acepta vence y pasa a la siguiente oleada, hasta agotarse con aviso', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarProgramado(dominio, { minutosHasta: 120 });
  for (const [indice, id] of ['c1', 'c2', 'c3', 'c4'].entries()) await sembrarCandidato(dominio, id, { distancia: indice + 1 });
  avanzarMinutos(dominio, 120 - PROGRAMACION.antelacionMin);
  await dominio.iniciarBusquedaProgramados();

  dominio.reloj.avanzar(BUSQUEDA.ofertaTtlS * 1000);
  await dominio.procesarOfertasVencidas();
  assert.deepEqual(await estadosDeOfertas(dominio, viaje.id), [
    ['c1', 'vencida'], ['c2', 'vencida'], ['c3', 'vencida'], ['c4', 'pendiente'],
  ]);

  dominio.reloj.avanzar(BUSQUEDA.ofertaTtlS * 1000);
  await dominio.procesarOfertasVencidas();
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'sin_choferes_disponibles');
  assert.equal(dominio.notificador.avisos.at(-1).mensaje, 'No encontramos un chofer disponible para tu viaje programado');
});
