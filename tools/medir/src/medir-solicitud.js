import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as pausar } from 'node:timers/promises';
import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { CENTRO_RESISTENCIA, desplazar, puntoAleatorio } from '@rumbo/simulador/geografia.js';
import { firmarToken, idDePasajero } from '@rumbo/simulador/identidades.js';
import { limpiarViajesSimulados } from '@rumbo/simulador/siembra.js';
import { leerMetricas } from '@rumbo/simulador/simulador.js';
import { medirEndpoint } from './carga.js';
import { ESCENARIOS, esquemaEntorno, leerArgumentos } from './config.js';
import { estaOcupado, esperarListo, lanzarSimulador, levantarServicios } from './servicios.js';
import { filasDeTabla } from './tabla.js';

const CONEXIONES = 2;
const SOLICITUDES_POR_SEGUNDO = 5;
const HEALTH_POR_SEGUNDO = 50;
const CALENTAMIENTO_S = 10;
const HOLGURA_SIMULADOR_S = 10;
const PRIMER_PASAJERO_MEDIDO = 1001;
const PASAJEROS_MEDIDOS = 40;
const BYTES_POR_MB = 1024 * 1024;

const entorno = cargarConfig(esquemaEntorno, process.env);
const logger = crearLogger({ nivel: 'info', escribir: (linea) => process.stderr.write(`${linea}\n`) });

let argumentos;
try {
  argumentos = leerArgumentos(process.argv.slice(2));
} catch (error) {
  logger.error('Argumentos inválidos', { detalle: error.message });
  process.exit(1);
}

const urls = { trips: entorno.urlTrips, location: entorno.urlLocation };
if (await estaOcupado(urls.location) || await estaOcupado(urls.trips)) {
  logger.error('Los puertos de location o trips están ocupados: detener los servicios antes de medir');
  process.exit(1);
}

const resultados = [];
for (let corrida = 1; corrida <= argumentos.corridas; corrida++) {
  logger.info('Corrida', { escenario: argumentos.escenario, corrida });
  const fila = await correr(corrida);
  const { solicitudes, livianos } = filasDeTabla(fila);
  process.stderr.write(`${solicitudes}\n${livianos}\n`);
  resultados.push(fila);
}

const json = `${JSON.stringify(resultados, null, 2)}\n`;
if (argumentos.salida) await writeFile(argumentos.salida, json);
process.stdout.write(json);

async function correr(corrida) {
  const { escenario, duracionS, choferes } = argumentos;
  await dejarEstadoConocido();
  const servicios = levantarServicios({ modo: ESCENARIOS[escenario] });
  let simulador;
  try {
    await Promise.all([esperarListo(urls.location), esperarListo(urls.trips)]);
    if (escenario !== 'base') simulador = lanzarSimulador({ choferes, duracionS: duracionS + HOLGURA_SIMULADOR_S });
    await pausar(CALENTAMIENTO_S * 1000);

    const [solicitud, health] = await Promise.all([medirSolicitudes(duracionS), medirHealth(duracionS)]);
    const metricas = await leerMetricas({ urls, claveInterna: entorno.claveInterna });
    const resumenSimulador = simulador ? await simulador.resumen : null;

    return {
      escenario,
      corrida,
      modo: ESCENARIOS[escenario],
      choferes: escenario === 'base' ? 0 : choferes,
      duracionS,
      solicitud,
      health,
      asignacion: resumenSimulador?.latenciasMs.asignacion,
      simulador: resumenSimulador && { pedidosPorSegundo: resumenSimulador.pedidosPorSegundo, contadores: resumenSimulador.contadores },
      pedidosPorSegundo: redondear(solicitud.pedidosPorSegundo + health.pedidosPorSegundo + (resumenSimulador?.pedidosPorSegundo ?? 0)),
      lagEventLoopMs: { location: metricas.location.lagEventLoopMs, trips: metricas.trips.lagEventLoopMs },
      rssMb: {
        location: Math.round(metricas.location.memoria.rss / BYTES_POR_MB),
        trips: Math.round(metricas.trips.memoria.rss / BYTES_POR_MB),
      },
    };
  } finally {
    simulador?.detener();
    simulador?.resumen.catch(() => {});
    await servicios.detener();
  }
}

// Mismo volumen de datos en todas las corridas: se vacía lo que dejó la anterior.
async function dejarEstadoConocido() {
  const poolTrips = crearPool({ url: entorno.urlBaseTrips, logger });
  const poolLocation = crearPool({ url: entorno.urlBaseLocation, logger });
  try {
    await limpiarViajesSimulados(poolTrips);
    await poolLocation.query('TRUNCATE ultima_ubicacion, historial_ubicaciones');
  } finally {
    await Promise.all([poolTrips.end(), poolLocation.end()]);
  }
}

async function medirSolicitudes(duracionS) {
  const tokens = await Promise.all(Array.from({ length: PASAJEROS_MEDIDOS }, (_, i) => firmarToken(
    { id: idDePasajero(PRIMER_PASAJERO_MEDIDO + i), rol: 'pasajero' },
    { secreto: entorno.secretoJwt, validezS: duracionS + 120 },
  )));
  let siguiente = 0;
  const armarPedido = (pedido) => {
    const origen = puntoAleatorio(CENTRO_RESISTENCIA, 3000);
    pedido.headers = {
      Authorization: `Bearer ${tokens[siguiente++ % tokens.length]}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    };
    pedido.body = JSON.stringify({ origen, destino: desplazar(origen, { norteM: 1500, esteM: 0 }) });
    return pedido;
  };
  return medirEndpoint({
    duracionS,
    opciones: {
      url: urls.trips,
      connections: CONEXIONES,
      overallRate: SOLICITUDES_POR_SEGUNDO,
      requests: [{ method: 'POST', path: '/viajes', setupRequest: armarPedido }],
    },
  });
}

function medirHealth(duracionS) {
  return medirEndpoint({
    duracionS,
    opciones: { url: `${urls.location}/health`, connections: CONEXIONES, overallRate: HEALTH_POR_SEGUNDO },
  });
}

function redondear(valor) {
  return Math.round(valor * 10) / 10;
}
