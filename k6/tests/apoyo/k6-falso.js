import { idDeUsuario } from '../../lib/identidades.js';

export function respuesta(status, cuerpo) {
  const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
  return { status, body: texto, json: (ruta) => ruta.split('.').reduce((valor, clave) => valor?.[clave], JSON.parse(texto)) };
}

// Reemplaza los módulos k6/* para correr los escenarios en Node, contra un servidor falso que se pasa en `servidor`.
export function instalarK6Falso() {
  const metricas = {};
  const comprobaciones = [];

  class Metrica {
    constructor(nombre) {
      this.agregados = [];
      metricas[nombre] = this;
    }

    add(valor, etiquetas) {
      this.agregados.push({ valor, etiquetas });
    }
  }

  const k6 = {
    metricas,
    comprobaciones,
    servidor: null,
    exec: { scenario: { iterationInTest: 0, startTime: Date.now() }, vu: { idInTest: 1 } },
    Rate: Metrica,
    Counter: Metrica,
    Trend: Metrica,
    check(valor, reglas) {
      const resultados = Object.entries(reglas).map(([nombre, regla]) => ({ nombre, ok: Boolean(regla(valor)) }));
      comprobaciones.push(...resultados);
      return resultados.every(({ ok }) => ok);
    },
    reiniciar() {
      for (const metrica of Object.values(metricas)) metrica.agregados.length = 0;
      comprobaciones.length = 0;
    },
  };
  const pedir = (metodo, url, cuerpo, parametros) => k6.servidor(metodo, url, cuerpo, parametros);
  k6.http = {
    expectedStatuses: (...estados) => estados,
    request: pedir,
    batch: (pedidos) => pedidos.map((datos) => pedir(...datos)),
  };
  globalThis.__k6 = k6;
  return k6;
}

const PATRON_DE_EMAIL = /^t:carga-(?<tipo>[a-z]+)-(?<numero>\d+)@rumbo\.test$/;

export function usuarioDelToken(cabeceras) {
  const { tipo, numero } = cabeceras.Authorization.replace('Bearer ', '').match(PATRON_DE_EMAIL).groups;
  return { tipo, id: idDeUsuario(tipo, Number(numero)) };
}

// Responde como trips, location e identity en lo que usan los escenarios. Con `dobleGanador` acepta a dos choferes: es el defecto que la carrera tiene que detectar.
export function crearServidorFalso({ dobleGanador = false, estadoAlSolicitar = 'solicitado', estadoDeLogin = 200, estadoDeEstimacion = 200 } = {}) {
  const viajes = new Map();
  const llamadas = [];

  const servidor = (metodo, url, cuerpo, parametros) => {
    const ruta = new URL(url).pathname.replace(/^\/api\/[a-z]+/, '');
    llamadas.push({ metodo, ruta, cabeceras: parametros.headers });
    if (ruta === '/auth/login') return estadoDeLogin === 200 ? respuesta(200, { token: `t:${JSON.parse(cuerpo).email}` }) : respuesta(estadoDeLogin, { error: { codigo: 'LIMITE_EXCEDIDO' } });
    if (ruta === '/ubicaciones') return respuesta(202);
    if (ruta === '/viajes/estimacion') return respuesta(estadoDeEstimacion, { precioEstimadoCent: 1 });
    if (ruta === '/viajes') {
      const viaje = { id: `viaje-${viajes.size + 1}`, estado: estadoAlSolicitar, choferId: null, ganadores: 0 };
      viajes.set(viaje.id, viaje);
      return respuesta(201, viaje);
    }
    const [, , id, accion] = ruta.split('/');
    const viaje = viajes.get(id);
    if (metodo === 'GET') return respuesta(200, viaje);
    if (accion === 'cancelar') {
      viaje.estado = 'cancelado_pasajero';
      return respuesta(200, viaje);
    }
    if (viaje.estado === 'solicitado') {
      Object.assign(viaje, { estado: 'asignado', choferId: usuarioDelToken(parametros.headers).id, ganadores: 1 });
      return respuesta(200, viaje);
    }
    if (dobleGanador && viaje.ganadores === 1) {
      viaje.ganadores = 2;
      return respuesta(200, { ...viaje, choferId: usuarioDelToken(parametros.headers).id });
    }
    return respuesta(409, { error: { codigo: 'VIAJE_NO_DISPONIBLE' } });
  };
  return Object.assign(servidor, { viajes, llamadas });
}
