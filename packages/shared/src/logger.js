import api from '@opentelemetry/api';
import pino from 'pino';
import { obtenerContexto } from './contexto.js';
import { nombreDelServicio } from './servicio.js';

const { logs, trace } = api;
const NIVELES = ['debug', 'info', 'warn', 'error'];
const SEVERIDAD = { debug: 5, info: 9, warn: 13, error: 17 };
const CLAVE_SENSIBLE = /password|token|authorization|cookie|secret|internal-key|claveinterna/i;

export function crearLogger({ nivel = 'info', escribir = escribirEnSalida, servicio = nombreDelServicio() } = {}) {
  const salida = pino(
    {
      level: nivel,
      base: null,
      messageKey: 'mensaje',
      timestamp: () => `,"tiempo":"${new Date().toISOString()}"`,
      formatters: { level: (etiqueta) => ({ nivel: etiqueta }) },
      mixin: () => ({ ...(servicio && { servicio }), ...obtenerContexto(), ...identificadoresDeTraza() }),
    },
    { write: (linea) => escribir(linea.trimEnd()) },
  );
  const emisor = logs.getLogger('rumbo');

  const registrar = (nivelDeLinea) => (mensaje, campos = {}) => {
    const limpios = ocultar(campos);
    salida[nivelDeLinea](limpios, mensaje);
    if (NIVELES.indexOf(nivelDeLinea) < NIVELES.indexOf(nivel)) return;
    emisor.emit({
      severityNumber: SEVERIDAD[nivelDeLinea],
      severityText: nivelDeLinea,
      body: mensaje,
      attributes: { ...(servicio && { servicio }), ...obtenerContexto(), ...aplanar(limpios) },
    });
  };
  return { debug: registrar('debug'), info: registrar('info'), warn: registrar('warn'), error: registrar('error') };
}

export function crearRegistroDePedidos(logger, { metricas } = {}) {
  return (req, res, next) => {
    const inicio = performance.now();
    res.on('close', () => {
      const pedido = { metodo: req.method, ruta: req.originalUrl, estado: res.statusCode, duracionMs: Math.round(performance.now() - inicio) };
      logger.info('Pedido terminado', pedido);
      metricas?.registrarPedido({ ...pedido, ruta: patronDeRuta(req) });
    });
    next();
  };
}

function patronDeRuta(req) {
  return req.route ? `${req.baseUrl}${req.route.path}` : 'sin_ruta';
}

function identificadoresDeTraza() {
  const contexto = trace.getActiveSpan()?.spanContext();
  return contexto && trace.isSpanContextValid(contexto) ? { trace_id: contexto.traceId, span_id: contexto.spanId } : {};
}

function ocultar(valor, clave = '') {
  if (CLAVE_SENSIBLE.test(clave)) return '[OCULTO]';
  if (valor instanceof Error) return { nombre: valor.name, mensaje: valor.message, codigo: valor.code, stack: valor.stack };
  if (Array.isArray(valor)) return valor.map((elemento) => ocultar(elemento));
  if (valor?.constructor === Object) return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, ocultar(v, k)]));
  return valor;
}

function aplanar(campos) {
  return Object.fromEntries(Object.entries(campos).map(([clave, valor]) => [clave, typeof valor === 'object' && valor !== null ? JSON.stringify(valor) : valor]));
}

function escribirEnSalida(linea) {
  process.stdout.write(`${linea}\n`);
}
