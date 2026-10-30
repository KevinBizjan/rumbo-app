import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearAceptarOferta } from '../../src/dominio/casos-de-uso/aceptar-oferta.js';
import { Viaje } from '../../src/dominio/viaje.js';
import {
  AHORA, BUSQUEDA, CENTRO, CERCA, MARGEN_MIN, PASAJERO, prepararDominio, sembrarCandidato, sembrarOferta, sembrarViaje,
} from './preparar.js';

const chofer = (id) => ({ id, rol: 'chofer' });

async function viajeConOfertas(dominio, ...choferIds) {
  const viaje = await sembrarViaje(dominio, { estado: 'solicitado' });
  for (const [indice, id] of choferIds.entries()) {
    await sembrarCandidato(dominio, id);
    await sembrarOferta(dominio, viaje, id, { orden: indice + 1 });
  }
  return viaje;
}

async function estadoDeLasOfertas(dominio, viajeId) {
  return (await dominio.ofertas.listarDelViaje(viajeId)).map((oferta) => [oferta.choferId, oferta.estado]);
}

test('el chofer ofertado acepta: el viaje queda asignado con su chofer y su ventana', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');

  const asignado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.equal(asignado.estado, 'asignado');
  assert.equal(asignado.choferId, 'c1');
  assert.equal(asignado.asignadoEn.getTime(), AHORA.getTime());
  assert.equal(asignado.ventana.inicio.getTime(), AHORA.getTime() - MARGEN_MIN * 60_000);
  assert.equal(asignado.ventana.fin.getTime(), AHORA.getTime() + viaje.duracionEstS * 1000 + MARGEN_MIN * 60_000);
  assert.equal(asignado.version, viaje.version + 1);
  assert.deepEqual(await dominio.viajes.buscarPorId(viaje.id), asignado);
});

test('marca aceptada la oferta del chofer y cancela las demás, pendientes o en espera', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1', 'c2');
  await sembrarCandidato(dominio, 'c3');
  await sembrarOferta(dominio, viaje, 'c3', { estado: 'en_espera', oleada: 2, orden: 3, venceEn: null });

  await dominio.aceptarOferta({ usuario: chofer('c2'), viajeId: viaje.id });

  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'cancelada'], ['c2', 'aceptada'], ['c3', 'cancelada']]);
  const aceptada = await dominio.ofertas.buscarPorViajeYChofer(viaje.id, 'c2');
  assert.equal(aceptada.respondidaEn.getTime(), AHORA.getTime());
});

test('publica el cambio de estado y avisa al pasajero', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');

  const asignado = await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.deepEqual(dominio.eventos.publicados.map(({ viajeId, evento }) => [viajeId, evento.datos.estado, evento.datos.choferId]), [
    [viaje.id, 'asignado', 'c1'],
  ]);
  assert.deepEqual(dominio.notificador.avisos, [{
    usuarioId: asignado.pasajeroId, viajeId: viaje.id, tipo: 'viaje_asignado', mensaje: 'Un chofer aceptó tu viaje',
  }]);
});

test('un viaje que no existe responde NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: 'no-existe' }), { codigo: 'NO_ENCONTRADO' });
});

test('un chofer sin oferta para el viaje responde NO_ENCONTRADO y no cambia nada', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');
  await sembrarCandidato(dominio, 'intruso');

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('intruso'), viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
  assert.deepEqual(dominio.notificador.avisos, []);
});

test('una oferta vencida no se acepta aunque nadie la haya procesado todavía', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');
  dominio.reloj.avanzar(BUSQUEDA.ofertaTtlS * 1000);

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'OFERTA_INVALIDA' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
});

test('una oferta en espera, vencida o cancelada no se acepta', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'solicitado' });
  for (const [indice, estado] of ['en_espera', 'vencida', 'cancelada'].entries()) {
    await sembrarCandidato(dominio, estado);
    await sembrarOferta(dominio, viaje, estado, { estado, orden: indice + 1 });
  }

  for (const estado of ['en_espera', 'vencida', 'cancelada']) {
    await assert.rejects(dominio.aceptarOferta({ usuario: chofer(estado), viajeId: viaje.id }), { codigo: 'OFERTA_INVALIDA' }, estado);
  }

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
});

test('un chofer no habilitado no acepta aunque tenga la oferta, y todo queda como estaba', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'solicitado' });
  await sembrarCandidato(dominio, 'c1', { habilitado: false });
  await sembrarOferta(dominio, viaje, 'c1');

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'CHOFER_NO_HABILITADO' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
});

test('la habilitación se lee de la base al aceptar, no de cuando se creó la oferta', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');
  const perfil = await dominio.choferes.buscarPorId('c1');
  perfil.habilitado = false;
  await dominio.choferes.guardar(perfil);

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'CHOFER_NO_HABILITADO' });
});

test('un viaje cancelado o sin choferes responde VIAJE_NO_DISPONIBLE', async () => {
  const dominio = prepararDominio();
  const cancelado = await viajeConOfertas(dominio, 'c1');
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: cancelado.id });
  const agotado = await sembrarViaje(dominio, { estado: 'solicitado' });
  await sembrarOferta(dominio, agotado, 'c1', { estado: 'vencida' });
  const sinChoferes = await dominio.viajes.bloquearPorId(agotado.id);
  sinChoferes.marcarSinChoferes({ ahora: AHORA });
  await dominio.viajes.guardar(sinChoferes);

  for (const viaje of [cancelado, agotado]) {
    await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'VIAJE_NO_DISPONIBLE' });
  }
});

test('un viaje ya asignado a otro chofer responde VIAJE_NO_DISPONIBLE y conserva a su chofer', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1', 'c2');
  await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c2'), viajeId: viaje.id }), { codigo: 'VIAJE_NO_DISPONIBLE' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).choferId, 'c1');
});

test('aceptar dos veces el mismo viaje responde VIAJE_NO_DISPONIBLE la segunda vez', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');
  await dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'VIAJE_NO_DISPONIBLE' });

  assert.equal(dominio.notificador.avisos.length, 1);
});

test('un chofer con un viaje activo no acepta otro y la oferta sigue pendiente', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  await sembrarViaje(dominio, { choferId: 'c1', estado: 'en_curso' });
  const viaje = await sembrarViaje(dominio, { estado: 'solicitado' });
  await sembrarOferta(dominio, viaje, 'c1');

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'CHOFER_OCUPADO' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'pendiente']]);
});

test('un chofer con un programado cuya ventana se solapa no acepta un viaje inmediato', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const programado = Viaje.solicitar({
    pasajeroId: 'otro', origen: CENTRO, destino: CERCA, ahora: AHORA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
  });
  programado.estado = 'programado';
  programado.programadoPara = new Date(AHORA.getTime() + 5 * 60_000);
  programado.asignar({ chofer: { usuarioId: 'c1', habilitado: true }, margenMin: MARGEN_MIN, ahora: AHORA });
  await dominio.viajes.crear(programado);
  const viaje = await sembrarViaje(dominio, { estado: 'solicitado' });
  await sembrarOferta(dominio, viaje, 'c1');

  await assert.rejects(dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), { codigo: 'CHOFER_OCUPADO' });
});

test('dos choferes aceptan a la vez: gana el primero y el segundo recibe VIAJE_NO_DISPONIBLE', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1', 'c2');

  const resultados = await Promise.allSettled([
    dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }),
    dominio.aceptarOferta({ usuario: chofer('c2'), viajeId: viaje.id }),
  ]);

  assert.deepEqual(resultados.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal(resultados[1].reason.codigo, 'VIAJE_NO_DISPONIBLE');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'aceptada'], ['c2', 'cancelada']]);
});

test('un chofer con dos viajes ofertados los acepta a la vez: toma uno y el otro responde CHOFER_OCUPADO', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const primero = await sembrarViaje(dominio, { estado: 'solicitado' });
  const segundo = await sembrarViaje(dominio, { estado: 'solicitado' });
  await sembrarOferta(dominio, primero, 'c1');
  await sembrarOferta(dominio, segundo, 'c1');

  const resultados = await Promise.allSettled([
    dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: primero.id }),
    dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: segundo.id }),
  ]);

  assert.deepEqual(resultados.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal(resultados[1].reason.codigo, 'CHOFER_OCUPADO');
  assert.equal((await dominio.viajes.buscarPorId(segundo.id)).estado, 'solicitado');
});

test('cancelar y aceptar a la vez, resultado A: si la cancelación entra primero, aceptar responde VIAJE_NO_DISPONIBLE', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');

  const [cancelacion, aceptacion] = await Promise.allSettled([
    dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id }),
    dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }),
  ]);

  const final = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(cancelacion.status, 'fulfilled');
  assert.equal(aceptacion.reason.codigo, 'VIAJE_NO_DISPONIBLE');
  assert.deepEqual([final.estado, final.choferId], ['cancelado_pasajero', null]);
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'cancelada']]);
});

test('cancelar y aceptar a la vez, resultado B: si la aceptación entra primero, el viaje se asigna y enseguida se cancela', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');

  const [aceptacion, cancelacion] = await Promise.allSettled([
    dominio.aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }),
    dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id }),
  ]);

  const final = await dominio.viajes.buscarPorId(viaje.id);
  assert.deepEqual([aceptacion.status, cancelacion.status], ['fulfilled', 'fulfilled']);
  assert.deepEqual([final.estado, final.choferId], ['cancelado_pasajero', 'c1']);
  assert.ok(dominio.notificador.avisos.some((aviso) => aviso.usuarioId === 'c1' && aviso.tipo === 'viaje_cancelado'));
  const ocupados = await dominio.viajes.buscarChoferesOcupados({ choferIds: ['c1'], ventana: final.ventana });
  assert.deepEqual(ocupados, []);
});

test('bloquea primero el viaje y después el chofer, nunca al revés', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1');
  const bloqueos = [];
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      viajes: { ...repositorios.viajes, bloquearPorId: (id) => (bloqueos.push('viaje'), repositorios.viajes.bloquearPorId(id)) },
      choferes: { ...repositorios.choferes, bloquearPorId: (id) => (bloqueos.push('chofer'), repositorios.choferes.bloquearPorId(id)) },
    })),
  };
  const aceptarOferta = crearAceptarOferta({
    uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj, margenMin: MARGEN_MIN,
  });

  await aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.deepEqual(bloqueos, ['viaje', 'chofer']);
});

test('si la asignación falla no queda nada escrito ni se avisa a nadie', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1', 'c2');
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      ofertas: { ...repositorios.ofertas, guardar: async () => { throw new Error('falla la base'); } },
    })),
  };
  const aceptarOferta = crearAceptarOferta({
    uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj, margenMin: MARGEN_MIN,
  });

  await assert.rejects(aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id }), /falla la base/);

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'pendiente'], ['c2', 'pendiente']]);
  assert.deepEqual(dominio.notificador.avisos, []);
  assert.deepEqual(dominio.eventos.publicados, []);
});

test('la oferta se marca aceptada recién cuando el viaje ya terminó de guardarse', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConOfertas(dominio, 'c1', 'c2');
  let viajeGuardado = false;
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      viajes: {
        ...repositorios.viajes,
        guardar: async (actual) => {
          await new Promise((resolver) => setImmediate(resolver));
          viajeGuardado = true;
          return repositorios.viajes.guardar(actual);
        },
      },
      ofertas: {
        ...repositorios.ofertas,
        guardar: async (oferta) => {
          assert.ok(viajeGuardado, 'se guardó la oferta antes de terminar de guardar el viaje');
          return repositorios.ofertas.guardar(oferta);
        },
      },
    })),
  };
  const aceptarOferta = crearAceptarOferta({
    uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj, margenMin: MARGEN_MIN,
  });

  await aceptarOferta({ usuario: chofer('c1'), viajeId: viaje.id });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'asignado');
  assert.deepEqual(await estadoDeLasOfertas(dominio, viaje.id), [['c1', 'aceptada'], ['c2', 'cancelada']]);
});
