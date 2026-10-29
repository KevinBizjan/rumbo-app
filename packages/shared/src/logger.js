import { obtenerContexto } from './contexto.js';

const NIVELES = { debug: 10, info: 20, warn: 30, error: 40 };
const CLAVE_SENSIBLE = /password|token|authorization|cookie|secret|internal-key|claveinterna/i;

export function crearLogger({ nivel = 'info', escribir = escribirEnSalida } = {}) {
  const registrar = (nivelDeLinea) => (mensaje, campos = {}) => {
    if (NIVELES[nivelDeLinea] < NIVELES[nivel]) return;
    const linea = { tiempo: new Date().toISOString(), nivel: nivelDeLinea, mensaje, ...obtenerContexto(), ...campos };
    escribir(JSON.stringify(linea, ocultarSensibles));
  };
  return { debug: registrar('debug'), info: registrar('info'), warn: registrar('warn'), error: registrar('error') };
}

export function crearRegistroDePedidos(logger) {
  return (req, res, next) => {
    const inicio = performance.now();
    res.on('close', () => {
      logger.info('Pedido terminado', {
        metodo: req.method,
        ruta: req.originalUrl,
        estado: res.statusCode,
        duracionMs: Math.round(performance.now() - inicio),
      });
    });
    next();
  };
}

function ocultarSensibles(clave, valor) {
  if (CLAVE_SENSIBLE.test(clave)) return '[OCULTO]';
  if (valor instanceof Error) return { nombre: valor.name, mensaje: valor.message, codigo: valor.code, stack: valor.stack };
  return valor;
}

function escribirEnSalida(linea) {
  process.stdout.write(`${linea}\n`);
}
