import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { firmarToken, idDeChofer, idDePasajero } from '@rumbo/simulador/identidades.js';
import { resumir } from '@rumbo/simulador/percentiles.js';
import { limpiarViajesSimulados, sembrarChoferes } from '@rumbo/simulador/siembra.js';
import { filaDeCarrera, resumirExitosas } from './carrera.js';
import { esquemaEntornoCarrera, leerArgumentosCarrera } from './config.js';
import { estaOcupado, esperarListo, levantarTrips } from './servicios.js';

const BYTES_POR_MB = 1024 * 1024;
const VALIDEZ_TOKEN_S = 3600;

const entorno = cargarConfig(esquemaEntornoCarrera, process.env);
const logger = crearLogger({ nivel: 'info', escribir: (linea) => process.stderr.write(`${linea}\n`) });

let argumentos;
try {
  argumentos = leerArgumentosCarrera(process.argv.slice(2));
} catch (error) {
  logger.error('Argumentos inválidos', { detalle: error.message });
  process.exit(1);
}

if (await estaOcupado(entorno.urlTrips)) {
  logger.error('El puerto de trips está ocupado: detener el servicio antes de medir');
  process.exit(1);
}

const pool = crearPool({ url: entorno.urlBaseTrips, logger });
const choferes = Array.from({ length: argumentos.aceptaciones }, (_, indice) => ({ id: idDeChofer(indice + 1) }));
const tokens = await Promise.all(
  choferes.map((chofer) => firmarToken({ id: chofer.id, rol: 'chofer' }, { secreto: entorno.secretoJwt, validezS: VALIDEZ_TOKEN_S })),
);

const resultados = [];
try {
  for (let corrida = 1; corrida <= argumentos.corridas; corrida++) {
    logger.info('Corrida', { bloqueo: argumentos.bloqueo, corrida });
    const fila = await correr(corrida);
    process.stderr.write(`${filaDeCarrera(fila)}\n`);
    resultados.push(fila);
  }
} finally {
  await pool.end();
}

const json = `${JSON.stringify(resultados, null, 2)}\n`;
if (argumentos.salida) await writeFile(argumentos.salida, json);
process.stdout.write(json);

async function correr(corrida) {
  await dejarEstadoConocido();
  const servicio = levantarTrips({ bloqueo: argumentos.bloqueo });
  try {
    await esperarListo(entorno.urlTrips);
    const inicio = performance.now();
    const latencias = [];
    const estados = {};
    const exitosasPorViaje = [];
    let conVariasAceptadasEnLaBase = 0;
    let duracionRafagasMs = 0;

    for (let numero = 0; numero < argumentos.viajes; numero++) {
      const viajeId = await prepararViaje();
      const rafaga = await lanzarRafaga(viajeId);
      duracionRafagasMs += rafaga.duracionMs;
      latencias.push(...rafaga.latenciasMs);
      for (const [estado, cantidad] of Object.entries(rafaga.estados)) estados[estado] = (estados[estado] ?? 0) + cantidad;
      exitosasPorViaje.push(rafaga.estados[200] ?? 0);
      if (await ofertasAceptadas(viajeId) > 1) conVariasAceptadasEnLaBase += 1;
      await cancelarViaje(viajeId);
    }

    const metricas = await leerMetricas();
    return {
      bloqueo: argumentos.bloqueo,
      corrida,
      viajes: argumentos.viajes,
      aceptacionesPorViaje: argumentos.aceptaciones,
      duracionTotalS: redondear((performance.now() - inicio) / 1000),
      duracionRafagasS: redondear(duracionRafagasMs / 1000),
      exitosas: resumirExitosas(exitosasPorViaje),
      viajesConVariasOfertasAceptadasEnLaBase: conVariasAceptadasEnLaBase,
      aceptar: { latenciaMs: resumir(latencias), estados },
      pedidosPorSegundo: redondear(latencias.length / (duracionRafagasMs / 1000)),
      lagEventLoopMs: metricas.lagEventLoopMs,
      rssMb: Math.round(metricas.memoria.rss / BYTES_POR_MB),
    };
  } finally {
    await servicio.detener();
  }
}

// Mismo volumen de datos en todas las corridas: se borra lo que dejaron las anteriores y se vuelve a sembrar.
async function dejarEstadoConocido() {
  await limpiarViajesSimulados(pool);
  await sembrarChoferes(pool, choferes);
}

async function prepararViaje() {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO viajes (id, pasajero_id, estado, origen_lat, origen_lng, destino_lat, destino_lng,
                         distancia_est_m, duracion_est_s, precio_estimado_cent)
     VALUES ($1, $2, 'solicitado', -27.4512, -58.9867, -27.4612, -58.9767, 1800, 216, 366000)`,
    [id, idDePasajero(1)],
  );
  await pool.query(
    `INSERT INTO ofertas (id, viaje_id, chofer_id, orden, oleada, estado, vence_en)
     SELECT gen_random_uuid(), $1, chofer_id, orden, 1, 'pendiente', now() + interval '10 minutes'
     FROM unnest($2::uuid[]) WITH ORDINALITY AS ofrecidas(chofer_id, orden)`,
    [id, choferes.map((chofer) => chofer.id)],
  );
  return id;
}

// Los pedidos salen juntos y se mide cuánto tarda cada uno en volver.
async function lanzarRafaga(viajeId) {
  const inicio = performance.now();
  const respuestas = await Promise.all(tokens.map(async (token) => {
    const desde = performance.now();
    const respuesta = await fetch(`${entorno.urlTrips}/viajes/${viajeId}/aceptar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': randomUUID() },
    });
    await respuesta.arrayBuffer();
    return { estado: respuesta.status, milisegundos: performance.now() - desde };
  }));
  const estados = {};
  for (const { estado } of respuestas) estados[estado] = (estados[estado] ?? 0) + 1;
  return { duracionMs: performance.now() - inicio, latenciasMs: respuestas.map((r) => r.milisegundos), estados };
}

async function ofertasAceptadas(viajeId) {
  const { rows: [{ cantidad }] } = await pool.query(
    "SELECT count(*)::int AS cantidad FROM ofertas WHERE viaje_id = $1 AND estado = 'aceptada'",
    [viajeId],
  );
  return cantidad;
}

// Cancelar el viaje libera al chofer que lo ganó, así el siguiente viaje vuelve a tener a todos disponibles.
async function cancelarViaje(viajeId) {
  await pool.query("UPDATE ofertas SET estado = 'cancelada' WHERE viaje_id = $1 AND estado IN ('pendiente', 'en_espera')", [viajeId]);
  await pool.query(
    "UPDATE viajes SET estado = 'cancelado_operador', cancelado_por = 'operador', motivo_cancelacion = 'medición', actualizado_en = now() WHERE id = $1",
    [viajeId],
  );
}

async function leerMetricas() {
  const respuesta = await fetch(`${entorno.urlTrips}/metricas`, { headers: { 'X-Internal-Key': entorno.claveInterna } });
  if (!respuesta.ok) throw new Error(`/metricas respondió ${respuesta.status}`);
  return respuesta.json();
}

function redondear(valor) {
  return Math.round(valor * 10) / 10;
}
