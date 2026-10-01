import { obtenerContexto } from './contexto.js';

export function crearErrorHttp(estado, codigo, mensaje, detalles) {
  return Object.assign(new Error(mensaje), { estadoHttp: estado, codigo, detalles });
}

export function crearManejadorDeErrores({ mapa, logger }) {
  const rutaInexistente = (req, res, next) => {
    next(crearErrorHttp(404, 'NO_ENCONTRADO', 'Recurso no encontrado'));
  };
  const manejarError = (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const { estado, codigo, mensaje, detalles } = traducir(error, mapa);
    if (estado >= 500) logger.error('Error no controlado', { error });
    else logger.warn('Pedido rechazado', { estado, codigo });
    const idCorrelacion = obtenerContexto().idPedido;
    res.status(estado).json({ error: { codigo, mensaje, idCorrelacion, detalles } });
  };
  return [rutaInexistente, manejarError];
}

function traducir(error, mapa) {
  if (error.esDeDominio && mapa[error.codigo]) {
    return { estado: mapa[error.codigo], codigo: error.codigo, mensaje: error.message };
  }
  if (error.estadoHttp) {
    return { estado: error.estadoHttp, codigo: error.codigo, mensaje: error.message, detalles: error.detalles };
  }
  if (error.type === 'entity.too.large') {
    return { estado: 413, codigo: 'CUERPO_DEMASIADO_GRANDE', mensaje: 'El cuerpo supera el tamaño permitido' };
  }
  if (error.expose && error.status < 500) {
    return { estado: 400, codigo: 'VALIDACION_FALLIDA', mensaje: 'El pedido está mal formado' };
  }
  return { estado: 500, codigo: 'ERROR_INTERNO', mensaje: 'Error interno' };
}
