import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearProcesarOfertasVencidas } from '../../src/dominio/casos-de-uso/procesar-ofertas-vencidas.js';
import { AHORA, BUSQUEDA, CENTRO, CERCA, PASAJERO, prepararDominio, sembrarCandidato } from './preparar.js';

const TTL_MS = BUSQUEDA.ofertaTtlS * 1000;
const chofer = (id) => ({ id, rol: 'chofer' });

async function solicitarConCandidatos(dominio, cantidad) {
  for (let distancia = 1; distancia <= cantidad; distancia++) await sembrarCandidato(dominio, `c${distancia}`, { distancia });
  return dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });
}

async function resumen(dominio, viajeId) {
  const ofertas = await dominio.ofertas.listarDelViaje(viajeId);
  return ofertas.map((oferta) => `${oferta.choferId}:${oferta.estado}`);
}

test('mientras ninguna oferta venció no hay nada que procesar', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 5);
  dominio.reloj.avanzar(TTL_MS - 1);

  assert.equal(await dominio.procesarOfertasVencidas(), 0);

  assert.deepEqual(await resumen(dominio, viaje.id), ['c1:pendiente', 'c2:pendiente', 'c3:pendiente', 'c4:en_espera', 'c5:en_espera']);
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
});

test('al vencer la primera oleada se promueve la segunda y el viaje sigue buscando', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 5);
  dominio.reloj.avanzar(TTL_MS);

  assert.equal(await dominio.procesarOfertasVencidas(), 1);

  assert.deepEqual(await resumen(dominio, viaje.id), ['c1:vencida', 'c2:vencida', 'c3:vencida', 'c4:pendiente', 'c5:pendiente']);
  const [, , , cuarta] = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.equal(cuarta.venceEn.getTime(), AHORA.getTime() + 2 * TTL_MS);
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(dominio.notificador.avisos, []);
});

test('la oferta de la segunda oleada ya se puede aceptar y la de la primera no', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 5);
  dominio.reloj.avanzar(TTL_MS);
  await dominio.procesarOfertasVencidas();

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'OFERTA_INVALIDA' });
  const asignado = await dominio.aceptarOferta({ usuario: chofer('c4'), viajeId: viaje.id });

  assert.equal(asignado.choferId, 'c4');
  assert.deepEqual(await resumen(dominio, viaje.id), ['c1:vencida', 'c2:vencida', 'c3:vencida', 'c4:aceptada', 'c5:cancelada']);
});

test('al agotarse las oleadas el viaje pasa a sin_choferes_disponibles y se avisa al pasajero', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 5);
  dominio.reloj.avanzar(TTL_MS);
  await dominio.procesarOfertasVencidas();
  dominio.reloj.avanzar(TTL_MS);

  assert.equal(await dominio.procesarOfertasVencidas(), 1);

  const final = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(final.estado, 'sin_choferes_disponibles');
  assert.equal(final.choferId, null);
  assert.ok((await resumen(dominio, viaje.id)).every((oferta) => oferta.endsWith(':vencida')));
  assert.deepEqual(dominio.notificador.avisos, [{
    usuarioId: PASAJERO.id, viajeId: viaje.id, tipo: 'sin_choferes_disponibles', mensaje: 'No encontramos un chofer disponible para tu viaje',
  }]);
  assert.deepEqual(dominio.eventos.publicados.map(({ evento }) => evento.datos.estado), ['sin_choferes_disponibles']);
});

test('una oferta vencida de un viaje sin más oleadas lo cierra aunque nadie haya llamado al servicio', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 2);
  dominio.reloj.avanzar(TTL_MS);

  await dominio.procesarOfertasVencidas();

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'sin_choferes_disponibles');
});

test('procesar de nuevo no repite nada: ni promueve otra oleada ni vuelve a avisar', async () => {
  const dominio = prepararDominio();
  await solicitarConCandidatos(dominio, 2);
  dominio.reloj.avanzar(TTL_MS);
  await dominio.procesarOfertasVencidas();

  assert.equal(await dominio.procesarOfertasVencidas(), 0);

  assert.equal(dominio.notificador.avisos.length, 1);
  assert.equal(dominio.eventos.publicados.length, 1);
});

test('procesa varios viajes en un mismo ciclo y deja intactos los que todavía no vencen', async () => {
  const dominio = prepararDominio();
  const primero = await solicitarConCandidatos(dominio, 2);
  dominio.reloj.avanzar(TTL_MS / 2);
  const segundo = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });
  dominio.reloj.avanzar(TTL_MS / 2);

  assert.equal(await dominio.procesarOfertasVencidas(), 1);

  assert.equal((await dominio.viajes.buscarPorId(primero.id)).estado, 'sin_choferes_disponibles');
  assert.equal((await dominio.viajes.buscarPorId(segundo.id)).estado, 'solicitado');
});

test('un viaje programado sin más oleadas también pasa a sin_choferes_disponibles', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 1);
  const programado = await dominio.viajes.bloquearPorId(viaje.id);
  programado.estado = 'programado';
  programado.programadoPara = new Date(AHORA.getTime() + 3_600_000);
  await dominio.viajes.guardar(programado);
  dominio.reloj.avanzar(TTL_MS);

  await dominio.procesarOfertasVencidas();

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'sin_choferes_disponibles');
});

test('un viaje cancelado antes de que venza la oferta no se procesa ni se avisa', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 2);
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });
  dominio.reloj.avanzar(TTL_MS);

  assert.equal(await dominio.procesarOfertasVencidas(), 0);

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'cancelado_pasajero');
  assert.deepEqual(dominio.notificador.avisos, []);
});

test('si el ciclo falla a mitad no queda nada escrito ni se avisa', async () => {
  const dominio = prepararDominio();
  const viaje = await solicitarConCandidatos(dominio, 2);
  dominio.reloj.avanzar(TTL_MS);
  let guardadas = 0;
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      ofertas: {
        ...repositorios.ofertas,
        guardar: async (oferta) => {
          if (++guardadas === 2) throw new Error('la base se cortó');
          return repositorios.ofertas.guardar(oferta);
        },
      },
    })),
  };
  const procesar = crearProcesarOfertasVencidas({
    uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj, ofertaTtlS: BUSQUEDA.ofertaTtlS,
  });

  await assert.rejects(procesar(), /la base se cortó/);

  assert.deepEqual(await resumen(dominio, viaje.id), ['c1:pendiente', 'c2:pendiente']);
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(dominio.notificador.avisos, []);
  assert.equal(await dominio.procesarOfertasVencidas(), 1);
});

test('bloquea solo viajes: el vencimiento nunca toma el bloqueo de un chofer', async () => {
  const dominio = prepararDominio();
  await solicitarConCandidatos(dominio, 2);
  dominio.reloj.avanzar(TTL_MS);
  const bloqueos = [];
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      viajes: {
        ...repositorios.viajes,
        bloquearConOfertasVencidas: (consulta) => (bloqueos.push('viajes'), repositorios.viajes.bloquearConOfertasVencidas(consulta)),
      },
      choferes: { ...repositorios.choferes, bloquearPorId: (id) => (bloqueos.push('chofer'), repositorios.choferes.bloquearPorId(id)) },
    })),
  };
  const procesar = crearProcesarOfertasVencidas({
    uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj, ofertaTtlS: BUSQUEDA.ofertaTtlS,
  });

  await procesar();

  assert.deepEqual(bloqueos, ['viajes']);
});
