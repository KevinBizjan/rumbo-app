import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearProcesarOfertasVencidas } from '../../src/dominio/casos-de-uso/procesar-ofertas-vencidas.js';
import { crearUowPg } from '../../src/infra/db/uow-pg.js';
import { crearWorkerOfertas } from '../../src/infra/db/worker-ofertas.js';
import { crearEventosMemoria } from '../../src/infra/memoria/eventos-memoria.js';
import { crearNotificadorMemoria } from '../../src/infra/memoria/notificador-memoria.js';
import { esperarHasta, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, USUARIOS } from '../ayudas.js';

const { choferA } = USUARIOS;
let trips;
let lineas;
let logger;

before(async () => {
  trips = await levantarTrips();
});

beforeEach(async () => {
  await trips.reiniciar();
  lineas = [];
  logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineas.push(linea) });
});

after(() => trips.cerrar());

async function estadoDelViaje(viajeId) {
  const { rows: [{ estado }] } = await trips.base.query('SELECT estado FROM viajes WHERE id = $1', [viajeId]);
  return estado;
}

test('el worker sigue después de un ciclo fallido: lo registra y procesa en el ciclo siguiente', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id, venceEn: new Date(Date.now() - 1000) });
  const uowReal = crearUowPg(trips.base);
  let fallosPendientes = 1;
  const uow = {
    ejecutar: (trabajo) => (fallosPendientes-- > 0 ? Promise.reject(new Error('la base no responde')) : uowReal.ejecutar(trabajo)),
  };
  const procesar = crearProcesarOfertasVencidas({
    uow,
    notificador: crearNotificadorMemoria(),
    eventos: crearEventosMemoria(),
    reloj: { ahora: () => new Date() },
    ofertaTtlS: 20,
  });
  const worker = crearWorkerOfertas({ procesar, intervaloMs: 5, logger });

  worker.iniciar();
  await esperarHasta(async () => (await estadoDelViaje(viaje.id)) === 'sin_choferes_disponibles');
  await worker.detener();

  const fallo = lineas.map((linea) => JSON.parse(linea)).find((linea) => linea.mensaje === 'Falló un ciclo del worker de ofertas');
  assert.equal(fallo.nivel, 'error');
  assert.equal(fallo.error.mensaje, 'la base no responde');
  assert.ok(lineas.some((linea) => linea.includes('Ofertas vencidas procesadas')));
});

test('detener espera al ciclo en curso y no empieza otro; no hace falta esperar el intervalo', async () => {
  let llamadas = 0;
  let terminarCiclo;
  let empezoElCiclo;
  const empezo = new Promise((resolver) => { empezoElCiclo = resolver; });
  const procesar = () => {
    llamadas++;
    empezoElCiclo();
    return new Promise((resolver) => { terminarCiclo = () => resolver(0); });
  };
  const worker = crearWorkerOfertas({ procesar, intervaloMs: 60 * 60 * 1000, logger });

  worker.iniciar();
  await empezo;
  let detenido = false;
  const deteniendo = worker.detener().then(() => { detenido = true; });
  await Promise.resolve();
  assert.equal(detenido, false);

  terminarCiclo();
  await deteniendo;

  assert.equal(llamadas, 1);
});

test('detener un worker que nunca arrancó no falla', async () => {
  const worker = crearWorkerOfertas({ procesar: async () => 0, intervaloMs: 10, logger });

  await worker.detener();
});

test('varios ciclos a la vez no procesan dos veces el mismo viaje y ninguno queda sin procesar', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  const viajes = [];
  for (let i = 0; i < 6; i++) {
    const viaje = await sembrarViaje(trips.base);
    await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id, venceEn: new Date(Date.now() - 1000) });
    viajes.push(viaje.id);
  }
  const uow = crearUowPg(trips.base);
  const reloj = { ahora: () => new Date() };
  const crear = () => crearProcesarOfertasVencidas({
    uow, notificador: crearNotificadorMemoria(), eventos: crearEventosMemoria(), reloj, ofertaTtlS: 20,
  });

  const procesados = await Promise.all([crear()(), crear()(), crear()()]);

  assert.equal(procesados.reduce((suma, cantidad) => suma + cantidad, 0), viajes.length);
  for (const id of viajes) assert.equal(await estadoDelViaje(id), 'sin_choferes_disponibles');
});

test('iniciar dos veces no duplica los ciclos y se puede volver a iniciar después de detenerlo', async () => {
  let llamadas = 0;
  let avisarCiclo;
  const procesar = async () => {
    llamadas++;
    avisarCiclo?.();
    return 0;
  };
  const worker = crearWorkerOfertas({ procesar, intervaloMs: 60 * 60 * 1000, logger });

  worker.iniciar();
  worker.iniciar();
  await worker.detener();
  assert.equal(llamadas, 1);

  const otroCiclo = new Promise((resolver) => { avisarCiclo = resolver; });
  worker.iniciar();
  await otroCiclo;
  await worker.detener();

  assert.equal(llamadas, 2);
});
