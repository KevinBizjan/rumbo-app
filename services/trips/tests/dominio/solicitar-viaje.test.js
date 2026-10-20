import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearSolicitarViaje } from '../../src/dominio/casos-de-uso/solicitar-viaje.js';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import { AHORA, CENTRO, CERCA, LEJOS, PASAJERO, prepararDominio, sembrarCandidato } from './preparar.js';

test('crea un viaje solicitado del pasajero con el precio de la estimación', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');

  const viaje = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  const estimacion = await dominio.estimarViaje({ origen: CENTRO, destino: CERCA });
  assert.equal(viaje.estado, 'solicitado');
  assert.equal(viaje.pasajeroId, PASAJERO.id);
  assert.equal(viaje.choferId, null);
  assert.equal(viaje.precioEstimadoCent, estimacion.precioEstimadoCent);
  assert.deepEqual([viaje.distanciaEstM, viaje.duracionEstS], [estimacion.distanciaM, estimacion.duracionS]);
  assert.equal(viaje.creadoEn.getTime(), AHORA.getTime());
  assert.deepEqual(await dominio.viajes.buscarPorId(viaje.id), viaje);
});

test('guarda junto con el viaje una oferta por candidato, la primera oleada pendiente y el resto en espera', async () => {
  const dominio = prepararDominio();
  for (let distancia = 1; distancia <= 5; distancia++) await sembrarCandidato(dominio, `c${distancia}`, { distancia });

  const viaje = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  const ofertas = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.deepEqual(ofertas.map((o) => [o.choferId, o.oleada, o.estado]), [
    ['c1', 1, 'pendiente'], ['c2', 1, 'pendiente'], ['c3', 1, 'pendiente'],
    ['c4', 2, 'en_espera'], ['c5', 2, 'en_espera'],
  ]);
});

test('sin choferes disponibles el viaje se crea en sin_choferes_disponibles y sin ofertas', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1', { disponible: false });

  const viaje = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  assert.equal(viaje.estado, 'sin_choferes_disponibles');
  assert.equal(viaje.choferId, null);
  assert.equal(dominio.tablas.ofertas.size, 0);
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'sin_choferes_disponibles');
});

test('si location no responde el viaje queda sin_choferes_disponibles y no se ofrece a nadie', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  dominio.ubicaciones.caer();

  const viaje = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  assert.equal(viaje.estado, 'sin_choferes_disponibles');
  assert.equal(dominio.tablas.ofertas.size, 0);
});

test('no llama a location mientras la transacción está abierta', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');
  let transaccionAbierta = false;
  let consultoConTransaccion = false;
  const uow = {
    async ejecutar(trabajo) {
      transaccionAbierta = true;
      try {
        return await dominio.uow.ejecutar(trabajo);
      } finally {
        transaccionAbierta = false;
      }
    },
  };
  const buscarCandidatos = dominio.ubicaciones.buscarCandidatos;
  dominio.ubicaciones.buscarCandidatos = (busqueda) => {
    consultoConTransaccion ||= transaccionAbierta;
    return buscarCandidatos(busqueda);
  };
  const solicitarViaje = crearSolicitarViaje({
    estimarViaje: dominio.estimarViaje,
    iniciarBusqueda: dominio.iniciarBusqueda,
    uow,
    reloj: dominio.reloj,
  });

  await solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  assert.equal(consultoConTransaccion, false);
  assert.equal(dominio.tablas.ofertas.size, 1);
});

test('aplica las mismas validaciones que la estimación y no busca ni guarda nada si fallan', async () => {
  const dominio = prepararDominio();
  const igual = prepararDominio({ ruta: crearRutaFija({ distanciaM: 0, duracionS: 0 }) });
  await sembrarCandidato(dominio, 'c1');
  let consultas = 0;
  const buscarCandidatos = dominio.ubicaciones.buscarCandidatos;
  dominio.ubicaciones.buscarCandidatos = (busqueda) => {
    consultas++;
    return buscarCandidatos(busqueda);
  };

  await assert.rejects(dominio.solicitarViaje({ usuario: PASAJERO, origen: LEJOS, destino: CENTRO }), { codigo: 'FUERA_DE_ZONA' });
  await assert.rejects(igual.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CENTRO }), { codigo: 'ORIGEN_IGUAL_DESTINO' });

  assert.equal(consultas, 0);
  assert.equal(dominio.tablas.viajes.size, 0);
  assert.equal(igual.tablas.viajes.size, 0);
});

test('dos solicitudes del mismo pasajero crean dos viajes distintos', async () => {
  const dominio = prepararDominio();
  await sembrarCandidato(dominio, 'c1');

  const primero = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });
  const segundo = await dominio.solicitarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA });

  assert.notEqual(primero.id, segundo.id);
  assert.equal(dominio.tablas.viajes.size, 2);
});
