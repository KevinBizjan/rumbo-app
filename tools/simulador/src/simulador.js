import { crearPool } from '@rumbo/shared/db.js';
import { crearChofer } from './chofer.js';
import { crearClienteHttp } from './cliente-http.js';
import { dormir } from './espera.js';
import { CENTRO_RESISTENCIA, puntoAleatorio } from './geografia.js';
import { firmarToken, idDeChofer, idDePasajero } from './identidades.js';
import { crearPasajeros } from './pasajeros.js';
import { crearRegistro } from './registro.js';
import { limpiarViajesSimulados, sembrarChoferes } from './siembra.js';

const RADIO_CHOFERES_M = 5000;
const MARGEN_TOKEN_S = 120;
const VIAJES_POR_PASAJERO_POR_MIN = 10;

export async function simular({ entorno, parametros, logger }) {
  const { choferes: cantidad, intervaloMs, duracionS, viajesPorMin } = parametros;
  const urls = { trips: entorno.urlTrips, location: entorno.urlLocation };
  const registro = crearRegistro();
  const pedir = crearClienteHttp({ registro });
  const parada = new AbortController();
  const pool = crearPool({ url: entorno.urlBaseTrips, logger });

  try {
    const choferes = await prepararChoferes({ cantidad, entorno, duracionS });
    const pasajeros = await prepararPasajeros({ viajesPorMin, entorno, duracionS });
    await limpiarViajesSimulados(pool);
    await sembrarChoferes(pool, choferes);
    logger.info('Choferes sembrados', { choferes: choferes.length });

    const corriendo = choferes.map((chofer) => crearChofer({
      ...chofer, urls, pedir, registro, intervaloMs, senal: parada.signal,
    }).correr());
    // Cada chofer publica al menos una vez antes de que los pasajeros empiecen a pedir.
    await dormir(intervaloMs + 1000);
    corriendo.push(crearPasajeros({ pasajeros, urls, pedir, registro, viajesPorMin, senal: parada.signal }).correr());

    await dormir(duracionS * 1000);
    const servicios = await leerMetricas({ urls, claveInterna: entorno.claveInterna });
    parada.abort();
    await Promise.all(corriendo);
    return { parametros, ...resumenFinal(registro, duracionS), servicios };
  } finally {
    await pool.end();
  }
}

async function prepararChoferes({ cantidad, entorno, duracionS }) {
  return Promise.all(Array.from({ length: cantidad }, async (_, i) => {
    const id = idDeChofer(i + 1);
    const token = await firmarToken({ id, rol: 'chofer' }, { secreto: entorno.secretoJwt, validezS: duracionS + MARGEN_TOKEN_S });
    return { id, token, posicion: puntoAleatorio(CENTRO_RESISTENCIA, RADIO_CHOFERES_M) };
  }));
}

// Un pasajero no pide más de la mitad del límite de 30 por minuto, así el rate limit no distorsiona la medición.
async function prepararPasajeros({ viajesPorMin, entorno, duracionS }) {
  const cantidad = Math.ceil(viajesPorMin / VIAJES_POR_PASAJERO_POR_MIN);
  return Promise.all(Array.from({ length: cantidad }, async (_, i) => ({
    token: await firmarToken(
      { id: idDePasajero(i + 1), rol: 'pasajero' },
      { secreto: entorno.secretoJwt, validezS: duracionS + MARGEN_TOKEN_S },
    ),
  })));
}

export async function leerMetricas({ urls, claveInterna }) {
  const leer = async (url) => {
    try {
      const respuesta = await fetch(`${url}/metricas`, { headers: { 'X-Internal-Key': claveInterna } });
      return respuesta.ok ? await respuesta.json() : null;
    } catch {
      return null;
    }
  };
  return { trips: await leer(urls.trips), location: await leer(urls.location) };
}

function resumenFinal(registro, duracionS) {
  const resumen = registro.resumen();
  const pedidos = Object.values(resumen.latenciasMs).reduce((total, { cantidad }) => total + cantidad, 0);
  return { ...resumen, pedidosPorSegundo: Math.round((pedidos / duracionS) * 10) / 10 };
}
