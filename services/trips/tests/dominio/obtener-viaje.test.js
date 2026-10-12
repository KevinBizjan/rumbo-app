import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Oferta } from '../../src/dominio/oferta.js';
import { ADMINISTRADOR, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarViaje } from './preparar.js';

async function ofrecer(dominio, viaje, choferId, { estado = 'pendiente', segundos = 20 } = {}) {
  const venceEn = new Date(dominio.reloj.ahora().getTime() + segundos * 1000);
  await dominio.ofertas.crear(new Oferta({
    id: randomUUID(), viajeId: viaje.id, choferId, orden: 1, oleada: 1, estado, venceEn, creadoEn: dominio.reloj.ahora(), respondidaEn: null,
  }));
}

test('el pasajero dueño, el chofer asignado y el operador ven el viaje completo', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [PASAJERO, CHOFER, OPERADOR]) {
    const resultado = await dominio.obtenerViaje({ usuario, viajeId: viaje.id });
    assert.equal(resultado.vista, 'completa', usuario.rol);
    assert.equal(resultado.viaje.id, viaje.id);
  }
});

test('un pasajero ajeno, un chofer sin relación y un administrador reciben NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, ADMINISTRADOR]) {
    await assert.rejects(dominio.obtenerViaje({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }
});

test('un viaje que no existe da el mismo NO_ENCONTRADO que uno ajeno', async () => {
  const { obtenerViaje } = prepararDominio();

  await assert.rejects(obtenerViaje({ usuario: PASAJERO, viajeId: randomUUID() }), { codigo: 'NO_ENCONTRADO' });
});

test('un chofer con una oferta vigente ve el viaje en vista de oferta', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await ofrecer(dominio, viaje, OTRO_CHOFER.id);

  const resultado = await dominio.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: viaje.id });

  assert.equal(resultado.vista, 'oferta');
});

test('una oferta vencida, cancelada o en espera no da acceso al viaje', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await ofrecer(dominio, viaje, OTRO_CHOFER.id, { segundos: -1 });

  await assert.rejects(dominio.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });

  const enEspera = prepararDominio();
  const otro = await sembrarViaje(enEspera);
  await ofrecer(enEspera, otro, OTRO_CHOFER.id, { estado: 'en_espera' });
  await assert.rejects(enEspera.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: otro.id }), { codigo: 'NO_ENCONTRADO' });
});
