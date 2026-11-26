import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUSQUEDA, prepararDominio, sembrarCandidato, sembrarOferta, sembrarViaje } from './preparar.js';

const chofer = (id) => ({ id, rol: 'chofer' });

test('lista las ofertas pendientes y vigentes del chofer con el viaje ofrecido, la que vence antes primero', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const tarde = await sembrarViaje(dominio);
  const temprano = await sembrarViaje(dominio);
  await sembrarOferta(dominio, tarde, 'c1', { venceEn: new Date(dominio.reloj.ahora().getTime() + 30_000) });
  await sembrarOferta(dominio, temprano, 'c1', { venceEn: new Date(dominio.reloj.ahora().getTime() + 10_000) });

  const ofertas = await dominio.listarOfertasDelChofer({ usuario: chofer('c1') });

  assert.deepEqual(ofertas.map(({ oferta, viaje }) => [oferta.viajeId, viaje.id]), [
    [temprano.id, temprano.id], [tarde.id, tarde.id],
  ]);
});

test('no lista las ofertas vencidas, en espera, cerradas ni las de otros choferes', async () => {
  const dominio = prepararDominio();
  for (const id of ['c1', 'c2']) await sembrarCandidato(dominio, id);
  const viaje = await sembrarViaje(dominio);
  const otroViaje = await sembrarViaje(dominio);
  await sembrarOferta(dominio, viaje, 'c1', { estado: 'en_espera', venceEn: null });
  await sembrarOferta(dominio, otroViaje, 'c1', { estado: 'cancelada' });
  await sembrarOferta(dominio, viaje, 'c2');

  assert.deepEqual(await dominio.listarOfertasDelChofer({ usuario: chofer('c1') }), []);
});

test('una oferta pendiente deja de listarse en su instante de vencimiento aunque nadie la haya procesado', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const viaje = await sembrarViaje(dominio);
  await sembrarOferta(dominio, viaje, 'c1');

  assert.equal((await dominio.listarOfertasDelChofer({ usuario: chofer('c1') })).length, 1);
  dominio.reloj.avanzar(BUSQUEDA.ofertaTtlS * 1000 - 1);
  assert.equal((await dominio.listarOfertasDelChofer({ usuario: chofer('c1') })).length, 1);
  dominio.reloj.avanzar(1);
  assert.equal((await dominio.listarOfertasDelChofer({ usuario: chofer('c1') })).length, 0);
});

test('un chofer sin ofertas recibe una lista vacía', async () => {
  const dominio = prepararDominio();

  assert.deepEqual(await dominio.listarOfertasDelChofer({ usuario: chofer('nadie') }), []);
});

test('no lista la oferta de un viaje que ya no está buscando chofer', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  const viaje = await sembrarViaje(dominio);
  await sembrarOferta(dominio, viaje, 'c1');
  const cancelado = await dominio.viajes.bloquearPorId(viaje.id);
  cancelado.cancelar({ actor: 'pasajero', ahora: dominio.reloj.ahora() });
  await dominio.viajes.guardar(cancelado);

  assert.deepEqual(await dominio.listarOfertasDelChofer({ usuario: chofer('c1') }), []);
});
