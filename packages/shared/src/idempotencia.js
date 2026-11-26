import { createHash } from 'node:crypto';
import { crearErrorHttp } from './errores.js';
import { detallesDeValidacion, errorDeValidacion, esquemaClaveIdempotencia } from './seguridad.js';

export const USUARIO_ANONIMO = '00000000-0000-0000-0000-000000000000';

/**
 * Guarda el resultado de cada operación por (usuarioId, clave).
 * @typedef {object} StoreIdempotencia
 * @property {(usuarioId: string, clave: string, huella: string) => Promise<{ reservada: true } | { reservada: false, registro: RegistroIdempotencia | null }>} reservar
 *   Reserva la clave en estado en_proceso de forma atómica. Si ya existía devuelve su registro
 *   (null si desapareció entre el intento y la lectura).
 * @property {(usuarioId: string, clave: string, respuesta: { codigoHttp: number, cuerpo: unknown }) => Promise<void>} completar
 * @property {(usuarioId: string, clave: string) => Promise<void>} liberar  Borra la reserva solo si sigue en_proceso.
 * @property {() => Promise<number>} purgarVencidas  Borra las claves de más de 24 h y devuelve cuántas borró.
 *
 * @typedef {object} RegistroIdempotencia
 * @property {string} huella
 * @property {'en_proceso' | 'completada'} estado
 * @property {number | null} codigoHttp
 * @property {unknown} cuerpo
 */

export function exigirIdempotencia({ store, operacion, logger }) {
  return async (req, res, next) => {
    const clave = req.headers['idempotency-key'];
    if (clave === undefined) {
      return next(crearErrorHttp(400, 'CLAVE_IDEMPOTENCIA_REQUERIDA', 'Falta el encabezado Idempotency-Key'));
    }
    const formato = esquemaClaveIdempotencia.safeParse(clave);
    if (!formato.success) return next(errorDeValidacion(detallesDeValidacion('headers.idempotency-key', formato.error)));

    const usuarioId = req.usuario?.id ?? USUARIO_ANONIMO;
    const huella = calcularHuella(req);
    const reserva = await store.reservar(usuarioId, clave, huella);
    if (!reserva.reservada) return responderConLoGuardado({ registro: reserva.registro, huella, res, next, operacion, logger });

    guardarAntesDeResponder({ res, store, usuarioId, clave, operacion, logger });
    next();
  };
}

function calcularHuella(req) {
  return createHash('sha256')
    .update(`${req.method}\n${req.originalUrl}\n${JSON.stringify(req.body ?? {})}`)
    .digest('hex');
}

function responderConLoGuardado({ registro, huella, res, next, operacion, logger }) {
  if (registro && registro.huella !== huella) {
    return next(crearErrorHttp(422, 'IDEMPOTENCIA_CLAVE_REUTILIZADA', 'La clave ya se usó con otro pedido'));
  }
  if (!registro || registro.estado === 'en_proceso') {
    return next(crearErrorHttp(409, 'IDEMPOTENCIA_EN_PROCESO', 'La misma clave todavía se está procesando'));
  }
  logger.info('Respuesta repetida por idempotencia', { operacion });
  res.status(registro.codigoHttp).json(registro.cuerpo);
}

// Se guarda antes de enviar: si el cliente perdió la conexión y reintenta, encuentra la respuesta.
function guardarAntesDeResponder({ res, store, usuarioId, clave, operacion, logger }) {
  const enviar = res.json.bind(res);
  res.json = (cuerpo) => {
    const guardado = res.statusCode >= 500
      ? store.liberar(usuarioId, clave)
      : store.completar(usuarioId, clave, { codigoHttp: res.statusCode, cuerpo });
    guardado
      .catch((error) => logger.error('No se pudo guardar el resultado idempotente', { operacion, error }))
      .finally(() => enviar(cuerpo));
    return res;
  };
}
