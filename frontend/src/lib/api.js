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

let alVencerLaSesion = () => undefined;

export function registrarAlVencerLaSesion(manejador) {
  alVencerLaSesion = manejador;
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

async function llamar(servicio, metodo, ruta, { cuerpo, token, clave } = {}) {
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
  return { respuesta, datos: await leerRespuesta(respuesta) };
}

function idDeCorrelacion(respuesta, datos) {
  return datos?.error?.idCorrelacion ?? respuesta.headers.get('X-Request-Id');
}

export async function pedir(servicio, metodo, ruta, opciones) {
  const { respuesta, datos } = await llamar(servicio, metodo, ruta, opciones);
  if (!respuesta.ok) {
    const sesionVencida = respuesta.status === 401 && Boolean(opciones?.token);
    if (sesionVencida) alVencerLaSesion();
    throw new ErrorApi({
      estado: respuesta.status,
      codigo: sesionVencida ? 'SESION_VENCIDA' : (datos?.error?.codigo ?? 'ERROR'),
      mensaje: datos?.error?.mensaje ?? `Respuesta ${respuesta.status}`,
      idCorrelacion: idDeCorrelacion(respuesta, datos),
      detalles: datos?.error?.detalles,
      retryAfter: respuesta.headers.get('Retry-After'),
    });
  }
  return datos;
}

// Para las demos de observabilidad: devuelve estado, tiempo y cuerpo tal cual, sin lanzar por un 4xx o 5xx.
export async function pedirDetallado(servicio, metodo, ruta, opciones) {
  const inicio = performance.now();
  try {
    const { respuesta, datos } = await llamar(servicio, metodo, ruta, opciones);
    return { estado: respuesta.status, ms: Math.round(performance.now() - inicio), datos, idCorrelacion: idDeCorrelacion(respuesta, datos) };
  } catch (falla) {
    if (!(falla instanceof ErrorApi)) throw falla;
    return { estado: 0, ms: Math.round(performance.now() - inicio), datos: null, idCorrelacion: null };
  }
}

const MENSAJE_POR_CODIGO = {
  FUERA_DE_ZONA: 'El origen está fuera de la zona de servicio.',
  VIAJE_EXCEDE_MAXIMO: 'Ese destino queda demasiado lejos. Elegí uno más cercano.',
  ORIGEN_IGUAL_DESTINO: 'El origen y el destino no pueden ser el mismo lugar.',
  LIMITE_EXCEDIDO: 'Hiciste demasiados pedidos seguidos. Esperá unos segundos.',
  SIN_CONEXION: 'No hay conexión con el servidor. Revisá que esté funcionando.',
  CHOFER_OCUPADO: 'El chofer ya tiene otro viaje activo.',
  TRANSICION_INVALIDA: 'Ese viaje ya no se puede modificar.',
  NO_AUTENTICADO: 'El correo o la contraseña no son correctos.',
  SESION_VENCIDA: 'Tu sesión venció. Entrá de nuevo.',
  EMAIL_YA_REGISTRADO: 'Ya existe una cuenta con ese correo.',
};

// Al usuario nunca se le muestra un código: lo útil es el texto en español que ya trae la API.
export function mensajeAmable(error) {
  if (!(error instanceof ErrorApi)) return error.message || 'Algo falló en la página.';
  if (MENSAJE_POR_CODIGO[error.codigo]) return MENSAJE_POR_CODIGO[error.codigo];
  if (error.estado >= 500) return `Algo falló de nuestro lado. Probá de nuevo en un momento.${error.idCorrelacion ? ` (referencia ${error.idCorrelacion.slice(0, 8)})` : ''}`;
  const campos = error.detalles.map((detalle) => detalle.mensaje).join('; ');
  const espera = error.retryAfter ? ` Reintentá en ${error.retryAfter} s.` : '';
  return `${error.message}${campos ? `: ${campos}` : ''}.${espera}`.replace('..', '.');
}

export function mensajeDeError(error) {
  if (!(error instanceof ErrorApi)) return error.message || 'Algo falló en la página';
  const espera = error.retryAfter ? ` Reintentá en ${error.retryAfter} s.` : '';
  const campos = error.detalles.map((detalle) => `${detalle.campo}: ${detalle.mensaje}`).join('; ');
  return `${error.codigo} (${error.estado}): ${error.message}${campos ? ` [${campos}]` : ''}${espera}`;
}
