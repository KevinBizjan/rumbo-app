import { config } from './config.js';

const ESTADOS_TERMINALES = new Set(['finalizado', 'cancelado_pasajero', 'cancelado_chofer', 'cancelado_operador', 'sin_choferes_disponibles']);
const ESPERA_RECONEXION_MS = 1000;

export function esTerminal(estado) {
  return ESTADOS_TERMINALES.has(estado);
}

export function extraerEventos(texto) {
  const bloques = texto.replaceAll('\r\n', '\n').split('\n\n');
  const resto = bloques.pop();
  const eventos = [];
  for (const bloque of bloques) {
    let tipo = 'message';
    const datos = [];
    for (const linea of bloque.split('\n')) {
      if (linea.startsWith('event:')) tipo = linea.slice(6).trim();
      else if (linea.startsWith('data:')) datos.push(linea.slice(5).trim());
    }
    if (datos.length > 0) eventos.push({ tipo, datos: JSON.parse(datos.join('\n')) });
  }
  return { eventos, resto };
}

export function seguirViaje({ viajeId, token, alEstado, alPosicion, alConexion }) {
  let controlador = null;
  let detenido = false;
  let terminado = false;
  let temporizador = null;

  async function conectar() {
    controlador = new AbortController();
    try {
      const respuesta = await fetch(`${config.trips}/viajes/${viajeId}/eventos`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controlador.signal,
      });
      if (respuesta.status === 404 || respuesta.status === 401) {
        detenido = true;
        alConexion('cerrada');
        return;
      }
      if (!respuesta.ok) throw new Error('stream rechazado');
      alConexion('conectada');
      await leer(respuesta);
    } catch {
      if (detenido) return;
    }
    if (detenido || terminado) {
      alConexion('cerrada');
      return;
    }
    alConexion('reconectando');
    temporizador = setTimeout(conectar, ESPERA_RECONEXION_MS);
  }

  async function leer(respuesta) {
    const lector = respuesta.body.getReader();
    const decodificador = new TextDecoder();
    let pendiente = '';
    for (;;) {
      const { done, value } = await lector.read();
      if (done) return;
      const { eventos, resto } = extraerEventos(pendiente + decodificador.decode(value, { stream: true }));
      pendiente = resto;
      for (const evento of eventos) atender(evento);
    }
  }

  function atender({ tipo, datos }) {
    if (tipo === 'estado') {
      terminado = esTerminal(datos.estado);
      alEstado(datos);
    } else if (tipo === 'posicion') {
      alPosicion(datos);
    }
  }

  conectar();

  return {
    cortar() {
      controlador?.abort();
    },
    detener() {
      detenido = true;
      clearTimeout(temporizador);
      controlador?.abort();
    },
  };
}
