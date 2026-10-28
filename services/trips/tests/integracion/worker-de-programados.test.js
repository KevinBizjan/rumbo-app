import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearIniciarBusqueda } from '../../src/dominio/casos-de-uso/iniciar-busqueda.js';
import { crearIniciarBusquedaProgramados } from '../../src/dominio/casos-de-uso/iniciar-busqueda-programados.js';
import { crearRepositorioChoferesPg } from '../../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioViajesPg } from '../../src/infra/db/repositorio-viajes-pg.js';
import { crearUowPg } from '../../src/infra/db/uow-pg.js';
import { crearWorkerProgramados } from '../../src/infra/db/worker-programados.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearEventosMemoria } from '../../src/infra/memoria/eventos-memoria.js';
import { crearNotificadorMemoria } from '../../src/infra/memoria/notificador-memoria.js';
import { esperarHasta, levantarTrips, sembrarChofer, sembrarProgramado, ubicarChofer, USUARIOS } from '../ayudas.js';

const { choferA } = USUARIOS;
const ubicaciones = crearClienteUbicacionesMemoria();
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

test('el worker de programados sigue después de un ciclo fallido: lo registra y arranca la búsqueda en el ciclo siguiente', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
  const viaje = await sembrarProgramado(trips.base, { programadoPara: new Date(Date.now() + 5 * 60_000), antelacionMin: 30 });
  const uowReal = crearUowPg(trips.base);
  let fallosPendientes = 1;
  const uow = {
    ejecutar: (trabajo) => (fallosPendientes-- > 0 ? Promise.reject(new Error('la base no responde')) : uowReal.ejecutar(trabajo)),
  };
  const iniciarBusqueda = crearIniciarBusqueda({
    ubicaciones,
    choferes: crearRepositorioChoferesPg(trips.base),
    viajes: crearRepositorioViajesPg(trips.base),
    busqueda: { radioM: 5000, candidatosMax: 15, oleadaTamano: 3, ofertaTtlS: 20, margenMin: 10 },
  });
  const procesar = crearIniciarBusquedaProgramados({
    uow,
    iniciarBusqueda,
    notificador: crearNotificadorMemoria(),
    eventos: crearEventosMemoria(),
    reloj: { ahora: () => new Date() },
  });
  const worker = crearWorkerProgramados({ procesar, intervaloMs: 5, logger });

  worker.iniciar();
  await esperarHasta(async () => {
    const { rows } = await trips.base.query('SELECT 1 FROM ofertas WHERE viaje_id = $1', [viaje.id]);
    return rows.length > 0;
  });
  await worker.detener();

  const fallo = lineas.map((linea) => JSON.parse(linea)).find((linea) => linea.mensaje === 'Falló un ciclo del worker de programados');
  assert.equal(fallo.nivel, 'error');
  assert.equal(fallo.error.mensaje, 'la base no responde');
  assert.ok(lineas.some((linea) => linea.includes('Búsquedas de viajes programados iniciadas')));
});
