import { registrarStream } from '@rumbo/shared/servidor.js';
import { ESTADOS_ACTIVOS, ESTADOS_TERMINALES } from '../../dominio/estados.js';
import { eventoDeEstado } from '../../dominio/eventos.js';

export const LATIDO_MS = 15_000;

const CABECERAS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
};

// Se suscribe antes de leer el snapshot y guarda lo que llegue: así una transición entre la lectura y la
// apertura del stream no se pierde.
export function suscribirConBuffer(eventos, viajeId) {
  const pendientes = [];
  let destino = (evento) => pendientes.push(evento);
  const cancelar = eventos.suscribir(viajeId, (evento) => destino(evento));
  return {
    cancelar,
    activar(escuchador) {
      destino = escuchador;
      for (const evento of pendientes.splice(0)) escuchador(evento);
    },
  };
}

export function abrirStreamDeViaje({ res, viaje, suscripcion, posicionDe, intervaloPosicionMs, latidoMs = LATIDO_MS, logger }) {
  res.writeHead(200, CABECERAS);
  res.flushHeaders();
  registrarStream(res);

  let ultimaVersion = 0;
  let estado = viaje.estado;
  let choferId = viaje.choferId;
  let cerrado = false;
  let consultandoPosicion = false;
  const temporizadores = [];

  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    for (const temporizador of temporizadores) clearInterval(temporizador);
    suscripcion.cancelar();
    if (!res.writableEnded) res.end();
  }

  function escribir(texto) {
    if (!cerrado && !res.writableEnded) res.write(texto);
  }

  function enviarEstado({ datos }) {
    // Un evento con versión vieja ya está incluido en lo que se mandó: se descarta.
    if (datos.version <= ultimaVersion) return;
    ultimaVersion = datos.version;
    estado = datos.estado;
    choferId = datos.choferId;
    escribir(`event: estado\nid: ${datos.version}\ndata: ${JSON.stringify(datos)}\n\n`);
    if (ESTADOS_TERMINALES.includes(estado)) cerrar();
  }

  async function enviarPosicion() {
    if (consultandoPosicion || cerrado || !choferId || !ESTADOS_ACTIVOS.includes(estado)) return;
    consultandoPosicion = true;
    try {
      const posicion = await posicionDe(choferId);
      if (!posicion || !ESTADOS_ACTIVOS.includes(estado)) return;
      const datos = { lat: posicion.lat, lng: posicion.lng, actualizadoEn: new Date(posicion.actualizadoEn).toISOString() };
      escribir(`event: posicion\ndata: ${JSON.stringify(datos)}\n\n`);
    } catch (error) {
      logger.warn('No se pudo consultar la posición del chofer para el stream', { error });
    } finally {
      consultandoPosicion = false;
    }
  }

  res.on('close', cerrar);
  enviarEstado(eventoDeEstado(viaje));
  suscripcion.activar(enviarEstado);
  if (cerrado) return;
  temporizadores.push(setInterval(() => escribir(': latido\n\n'), latidoMs));
  temporizadores.push(setInterval(enviarPosicion, intervaloPosicionMs));
}
