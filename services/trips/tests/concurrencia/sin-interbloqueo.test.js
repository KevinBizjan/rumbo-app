import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  CENTRO, CERCA, comoChofer, crearCliente, esperarHasta, levantarTrips, sembrarChofer, sembrarChoferes, sembrarOferta, sembrarViaje,
  tokenDe, ubicarChofer, USUARIOS, verificarConsistencia,
} from '../ayudas.js';

const CHOFERES = 20;
const RONDAS = 5;
const DOBLES_CLICS = 3;
let trips;
let cliente;
let ubicaciones;
let choferes;

before(async () => {
  ubicaciones = crearClienteUbicacionesMemoria();
  trips = await levantarTrips({
    externos: { ubicaciones },
    variables: { OFERTA_TTL_S: '1', OLEADA_TAMANO: '5', WORKER_INTERVALO_MS: '2' },
  });
  cliente = crearCliente(trips.url);
  await trips.reiniciar();
  choferes = await sembrarChoferes(trips.base, CHOFERES);
  choferes.forEach((choferId, indice) => ubicarChofer(ubicaciones, choferId, indice + 1));
});

beforeEach(() => {
  trips.lineasDeLog.length = 0;
});

after(() => trips.cerrar());

function mezclar(lista) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

// TRUNCATE pide un bloqueo exclusivo de tabla y se cruza con el worker: se lo detiene mientras se reinician los datos.
async function reiniciarDatos() {
  await Promise.all(trips.workers.map((worker) => worker.detener()));
  await trips.base.query('TRUNCATE notificaciones, ofertas, cobros, viajes');
}

function arrancarWorkers() {
  trips.workers.forEach((worker) => worker.iniciar());
}

function sinErroresDeLaBase(etiqueta) {
  const problemas = trips.lineasDeLog.filter((linea) => /40P01|deadlock|Error no controlado/i.test(linea));
  assert.deepEqual(problemas, [], `${etiqueta}: errores de la base en el log`);
}

test('muchos choferes, pocos viajes, aceptaciones, cancelaciones, solicitudes y vencimientos cruzados: sin 500 ni 40P01', async () => {
  const pasajeros = [USUARIOS.pasajeroA, USUARIOS.pasajeroB, { id: randomUUID(), rol: 'pasajero' }];

  for (let ronda = 1; ronda <= RONDAS; ronda++) {
    await reiniciarDatos();
    const viajes = [];
    for (const pasajero of pasajeros) viajes.push(await sembrarViaje(trips.base, { pasajeroId: pasajero.id }));
    const ahora = Date.now();
    await Promise.all(viajes.flatMap((viaje) => choferes.map((choferId, indice) => sembrarOferta(trips.base, {
      viajeId: viaje.id,
      choferId,
      orden: indice + 1,
      oleada: indice < 10 ? 1 : 2,
      estado: indice < 10 ? 'pendiente' : 'en_espera',
      venceEn: indice < 10 ? new Date(ahora + 40 + Math.random() * 120) : null,
    }))));
    arrancarWorkers();

    const pedidos = [];
    for (const viaje of viajes) {
      for (const choferId of choferes) {
        for (let intento = 0; intento < DOBLES_CLICS; intento++) {
          pedidos.push(() => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: comoChofer(choferId) }));
        }
      }
    }
    viajes.forEach((viaje, indice) => {
      const dueño = tokenDe(pasajeros[indice]);
      pedidos.push(() => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: dueño, cuerpo: {} }));
      pedidos.push(() => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: dueño, cuerpo: {} }));
      pedidos.push(() => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, {
        token: tokenDe(USUARIOS.operador), cuerpo: { motivo: 'Prueba de concurrencia' },
      }));
      for (const choferId of choferes.slice(0, 4)) {
        pedidos.push(() => cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, {
          token: comoChofer(choferId), cuerpo: { motivo: 'No llego' },
        }));
      }
    });
    for (const choferId of choferes.slice(0, 10)) {
      pedidos.push(() => cliente.pedir('PUT', '/choferes/yo/disponibilidad', {
        token: comoChofer(choferId), cuerpo: { disponible: Math.random() < 0.5 },
      }));
    }
    for (let i = 0; i < 6; i++) {
      pedidos.push(() => cliente.pedir('POST', '/viajes', {
        token: tokenDe({ id: randomUUID(), rol: 'pasajero' }), cuerpo: { origen: CENTRO, destino: CERCA },
      }));
    }

    const respuestas = await Promise.all(mezclar(pedidos).map((pedir) => pedir()));

    const estados = respuestas.map((respuesta) => respuesta.estado);
    assert.ok(estados.every((estado) => estado < 500), `ronda ${ronda}: estados ${[...new Set(estados)].sort()}`);
    assert.ok(estados.every((estado) => estado !== 429), `ronda ${ronda}: algún pedido quedó limitado`);
    assert.ok(estados.includes(200), `ronda ${ronda}: nadie logró nada`);
    sinErroresDeLaBase(`ronda ${ronda}`);
    await verificarConsistencia(trips.base, `ronda ${ronda}`);
  }
});

test('las aceptaciones repetidas que esperan juntas el bloqueo del viaje no se interbloquean entre sí', async () => {
  const [elegido, ...otros] = choferes.slice(0, 4);
  const aceptaciones = [elegido, elegido, elegido, elegido, ...otros];
  const retenedor = await trips.base.connect();

  try {
    for (let ronda = 1; ronda <= 15; ronda++) {
      await reiniciarDatos();
      const viaje = await sembrarViaje(trips.base);
      await Promise.all([elegido, ...otros].map(
        (choferId, indice) => sembrarOferta(trips.base, { viajeId: viaje.id, choferId, orden: indice + 1 }),
      ));

      arrancarWorkers();
      // Un tercero retiene el viaje: todas las aceptaciones hacen cola detrás y se liberan juntas.
      await retenedor.query('BEGIN');
      await retenedor.query('SELECT 1 FROM viajes WHERE id = $1 FOR UPDATE', [viaje.id]);
      const enVuelo = Promise.all(aceptaciones.map(
        (choferId) => cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: comoChofer(choferId) }),
      ));
      await esperarHasta(async () => {
        const { rows: [{ esperando }] } = await trips.base.query(
          "SELECT count(*)::int AS esperando FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
        );
        return esperando >= aceptaciones.length;
      });
      await retenedor.query('COMMIT');
      const respuestas = await enVuelo;

      const estados = respuestas.map((respuesta) => respuesta.estado);
      assert.equal(estados.filter((estado) => estado === 200).length, 1, `ronda ${ronda}: estados ${estados}`);
      assert.ok(
        respuestas.every((r) => r.estado === 200 || (r.estado === 409 && r.cuerpo.error.codigo === 'VIAJE_NO_DISPONIBLE')),
        `ronda ${ronda}: estados ${estados}`,
      );
      sinErroresDeLaBase(`ronda ${ronda}`);
      await verificarConsistencia(trips.base, `ronda ${ronda}`);
    }
  } finally {
    retenedor.release();
  }
});

test('el orden inverso sí interbloquea: por eso se bloquea primero el viaje y después el chofer', async () => {
  await sembrarChofer(trips.base, { id: USUARIOS.choferA.id });
  const viaje = await sembrarViaje(trips.base);
  const bloquearViaje = (conexion) => conexion.query('SELECT 1 FROM viajes WHERE id = $1 FOR UPDATE', [viaje.id]);
  const bloquearChofer = (conexion) => conexion.query('SELECT 1 FROM choferes WHERE usuario_id = $1 FOR UPDATE', [USUARIOS.choferA.id]);
  const resolver = (promesa) => promesa.then(() => 'ok', (error) => error.code);
  const primera = await trips.base.connect();
  const segunda = await trips.base.connect();

  try {
    await primera.query('BEGIN');
    await segunda.query('BEGIN');
    await bloquearViaje(primera);
    await bloquearChofer(segunda);

    const resultados = await Promise.all([resolver(bloquearChofer(primera)), resolver(bloquearViaje(segunda))]);

    assert.deepEqual(resultados.sort(), ['40P01', 'ok']);
  } finally {
    await primera.query('ROLLBACK');
    await segunda.query('ROLLBACK');
    primera.release();
    segunda.release();
  }
});

test('con el mismo orden, viaje y después chofer, la segunda transacción espera a la primera y no hay interbloqueo', async () => {
  await sembrarChofer(trips.base, { id: USUARIOS.choferA.id });
  const viaje = await sembrarViaje(trips.base);
  const primera = await trips.base.connect();
  const segunda = await trips.base.connect();

  try {
    await primera.query('BEGIN');
    await segunda.query('BEGIN');
    await primera.query('SELECT 1 FROM viajes WHERE id = $1 FOR UPDATE', [viaje.id]);
    const esperando = segunda.query('SELECT 1 FROM viajes WHERE id = $1 FOR UPDATE', [viaje.id]);
    await primera.query('SELECT 1 FROM choferes WHERE usuario_id = $1 FOR UPDATE', [USUARIOS.choferA.id]);
    await primera.query('COMMIT');
    await esperando;
    await segunda.query('SELECT 1 FROM choferes WHERE usuario_id = $1 FOR UPDATE', [USUARIOS.choferA.id]);
    await segunda.query('COMMIT');
  } finally {
    primera.release();
    segunda.release();
  }
});
