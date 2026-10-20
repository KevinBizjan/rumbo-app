import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularTarifa } from '../../src/dominio/tarifa.js';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import {
  CENTRO, CERCA, CHOFER, OPERADOR, OTRO_CHOFER, PASAJERO, prepararDominio, sembrarCandidato, sembrarViaje, TARIFA,
} from './preparar.js';

const DIEZ_MINUTOS_MS = 10 * 60 * 1000;

async function viajeEnCurso(dominio) {
  const viaje = await sembrarViaje(dominio, { estado: 'en_curso' });
  dominio.reloj.avanzar(DIEZ_MINUTOS_MS);
  return viaje;
}

test('con el recorrido real cobra la tarifa de lo recorrido y guarda el cobro una sola vez', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);
  dominio.ubicaciones.fijarRecorrido(CHOFER.id, 2500);

  const { viaje: finalizado, cobro } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  const esperado = calcularTarifa(TARIFA, { distanciaM: 2500, duracionS: 600 });
  assert.equal(finalizado.estado, 'finalizado');
  assert.equal(finalizado.precioFinalCent, esperado);
  assert.equal(finalizado.baseTarifaFinal, 'recorrido_real');
  assert.deepEqual([finalizado.distanciaRealM, finalizado.duracionRealS], [2500, 600]);
  assert.equal(cobro.montoCent, esperado);
  assert.equal(cobro.estado, 'aprobado');
  assert.deepEqual(await dominio.viajes.buscarCobro(viaje.id), cobro);
  assert.equal(dominio.pasarela.cobros.length, 1);
});

test('si location no respondió cobra el precio estimado y lo deja marcado como estimación', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);

  const { viaje: finalizado, cobro } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(finalizado.baseTarifaFinal, 'estimacion');
  assert.equal(finalizado.precioFinalCent, viaje.precioEstimadoCent);
  assert.equal(finalizado.distanciaRealM, null);
  assert.equal(finalizado.duracionRealS, 600);
  assert.equal(cobro.montoCent, viaje.precioEstimadoCent);
});

test('la estimación y la tarifa final coinciden cuando el recorrido real es el estimado', async () => {
  const dominio = prepararDominio({ ruta: crearRutaFija({ distanciaM: 3000, duracionS: 600 }) });
  const estimacion = await dominio.estimarViaje({ origen: CENTRO, destino: CERCA });
  await sembrarCandidato(dominio, CHOFER.id);
  const viaje = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });
  viaje.asignar({ chofer: { usuarioId: CHOFER.id, habilitado: true }, margenMin: 10, ahora: dominio.reloj.ahora() });
  viaje.marcarEnCamino({ ahora: dominio.reloj.ahora() });
  viaje.iniciar({ ahora: dominio.reloj.ahora() });
  await dominio.viajes.guardar(viaje);
  dominio.reloj.avanzar(estimacion.duracionS * 1000);
  dominio.ubicaciones.fijarRecorrido(CHOFER.id, estimacion.distanciaM);

  const { viaje: finalizado } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(finalizado.precioFinalCent, estimacion.precioEstimadoCent);
  assert.equal(finalizado.precioFinalCent, finalizado.precioEstimadoCent);
});

test('un recorrido más largo que el máximo igual se cobra: el máximo solo limita la solicitud', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);
  dominio.ubicaciones.fijarRecorrido(CHOFER.id, TARIFA.distanciaMaxM + 10000);

  const { viaje: finalizado } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(finalizado.estado, 'finalizado');
  assert.equal(finalizado.distanciaRealM, TARIFA.distanciaMaxM + 10000);
});

test('con la pasarela caída el viaje sigue en curso, sin cobro, y responde SERVICIO_NO_DISPONIBLE', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);
  dominio.pasarela.caer();

  await assert.rejects(dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }), { codigo: 'SERVICIO_NO_DISPONIBLE' });

  const despues = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(despues.estado, 'en_curso');
  assert.equal(despues.version, viaje.version);
  assert.equal(await dominio.viajes.buscarCobro(viaje.id), null);
  assert.deepEqual(dominio.eventos.publicados, []);
});

test('el reintento tras recuperarse la pasarela finaliza y cobra una vez', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);
  dominio.pasarela.caer();
  await assert.rejects(dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }));
  dominio.pasarela.recuperar();

  const { viaje: finalizado } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(finalizado.estado, 'finalizado');
  assert.equal(dominio.pasarela.cobros.length, 1);
});

test('si no se puede guardar el cobro se deshace también el cambio de estado', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);
  await dominio.viajes.registrarCobro({
    id: 'cobro-previo', viajeId: viaje.id, montoCent: 1, estado: 'aprobado', referencia: 'previo', creadoEn: dominio.reloj.ahora(),
  });

  await assert.rejects(dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }));

  const despues = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(despues.estado, 'en_curso');
  assert.equal(despues.finalizadoEn, null);
});

test('finalizar dos veces cobra una sola vez y la segunda recibe TRANSICION_INVALIDA', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);

  await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });
  await assert.rejects(dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });

  assert.equal(dominio.pasarela.cobros.length, 1);
});

test('dos finalizaciones simultáneas: una cobra y la otra recibe TRANSICION_INVALIDA', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);

  const resultados = await Promise.allSettled([
    dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }),
    dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id }),
  ]);

  assert.deepEqual(resultados.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(resultados.find((r) => r.status === 'rejected').reason.codigo, 'TRANSICION_INVALIDA');
  assert.equal(dominio.pasarela.cobros.length, 1);
  assert.equal(dominio.tablas.cobros.size, 1);
});

test('un viaje que no está en curso no llega a la pasarela', async () => {
  const dominio = prepararDominio();
  const asignado = await sembrarViaje(dominio, { estado: 'asignado' });

  await assert.rejects(dominio.finalizarViaje({ usuario: CHOFER, viajeId: asignado.id }), { codigo: 'TRANSICION_INVALIDA' });

  assert.deepEqual(dominio.pasarela.cobros, []);
});

test('otro chofer, el pasajero y el operador reciben NO_ENCONTRADO y no se cobra', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);

  for (const usuario of [OTRO_CHOFER, PASAJERO, OPERADOR]) {
    await assert.rejects(dominio.finalizarViaje({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }

  assert.deepEqual(dominio.pasarela.cobros, []);
});

test('guarda el estado que devuelve la pasarela y publica el evento de finalizado', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeEnCurso(dominio);

  const { viaje: finalizado, cobro } = await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });

  assert.equal(cobro.referencia, 'memoria-1');
  assert.deepEqual(dominio.eventos.publicados.map(({ evento }) => evento.datos.estado), ['finalizado']);
  assert.equal(dominio.eventos.publicados[0].evento.datos.version, finalizado.version);
});
