import { config } from '../config.js';

export class ErrorApi extends Error {
  constructor({ estado, codigo, mensaje, idCorrelacion, detalles, retryAfter }) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
    this.idCorrelacion = idCorrelacion ?? null;
    this.detalles = detalles ?? [];
    this.retryAfter = retryAfter ?? null;
  }
}

export function nuevaClave() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function leerRespuesta(respuesta) {
  const texto = await respuesta.text();
  if (texto === '') return null;
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}

export async function pedir(servicio, metodo, ruta, { cuerpo, token, clave } = {}) {
  const encabezados = {};
  if (token) encabezados.Authorization = `Bearer ${token}`;
  if (clave) encabezados['Idempotency-Key'] = clave;
  if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';

  let respuesta;
  try {
    respuesta = await fetch(`${config[servicio]}${ruta}`, {
      method: metodo,
      headers: encabezados,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: `No hay conexión con ${servicio}` });
  }
  const datos = await leerRespuesta(respuesta);
  if (!respuesta.ok) {
    throw new ErrorApi({
      estado: respuesta.status,
      codigo: datos?.error?.codigo ?? 'ERROR',
      mensaje: datos?.error?.mensaje ?? `Respuesta ${respuesta.status}`,
      idCorrelacion: datos?.error?.idCorrelacion ?? respuesta.headers.get('X-Request-Id'),
      detalles: datos?.error?.detalles,
      retryAfter: respuesta.headers.get('Retry-After'),
    });
  }
  return datos;
}

export function mensajeDeError(error) {
  if (!(error instanceof ErrorApi)) return error.message || 'Algo falló en la página';
  const espera = error.retryAfter ? ` Reintentá en ${error.retryAfter} s.` : '';
  const campos = error.detalles.map((detalle) => `${detalle.campo}: ${detalle.mensaje}`).join('; ');
  return `${error.codigo} (${error.estado}): ${error.message}${campos ? ` [${campos}]` : ''}${espera}`;
}
