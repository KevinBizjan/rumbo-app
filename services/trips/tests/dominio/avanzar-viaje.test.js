import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHOFER, OPERADOR, OTRO_CHOFER, PASAJERO, prepararDominio, sembrarViaje } from './preparar.js';

test('el chofer asignado marca que va en camino y después inicia el viaje', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  const enCamino = await dominio.marcarEnCamino({ usuario: CHOFER, viajeId: viaje.id });
  dominio.reloj.avanzar(5 * 60 * 1000);
  const enCurso = await dominio.iniciarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(enCamino.estado, 'chofer_en_camino');
  assert.equal(enCurso.estado, 'en_curso');
  assert.equal(enCurso.iniciadoEn.getTime(), dominio.reloj.ahora().getTime());
  assert.equal(enCurso.version, viaje.version + 2);
});

test('no se puede iniciar un viaje que todavía no está en camino', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  await assert.rejects(dominio.iniciarViaje({ usuario: CHOFER, viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'asignado');
});

test('repetir un paso responde TRANSICION_INVALIDA y no cambia la versión', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });
  const enCamino = await dominio.marcarEnCamino({ usuario: CHOFER, viajeId: viaje.id });

  await assert.rejects(dominio.marcarEnCamino({ usuario: CHOFER, viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).version, enCamino.version);
});

test('un viaje solicitado todavía no tiene chofer y nadie puede marcarlo en camino', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);

  for (const usuario of [CHOFER, OTRO_CHOFER]) {
    await assert.rejects(dominio.marcarEnCamino({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });
  }
});

test('otro chofer, el pasajero y el operador reciben NO_ENCONTRADO al avanzar un viaje ajeno', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'chofer_en_camino' });

  for (const usuario of [OTRO_CHOFER, PASAJERO, OPERADOR]) {
    await assert.rejects(dominio.iniciarViaje({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'chofer_en_camino');
});

test('cada paso publica un evento de estado', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  await dominio.marcarEnCamino({ usuario: CHOFER, viajeId: viaje.id });
  await dominio.iniciarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.deepEqual(
    dominio.eventos.publicados.map(({ evento }) => [evento.tipo, evento.datos.estado]),
    [['estado', 'chofer_en_camino'], ['estado', 'en_curso']],
  );
});
