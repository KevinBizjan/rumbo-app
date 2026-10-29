import { config } from './config.js';

const registro = [];
const oyentes = new Set();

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

export function armarCurl({ metodo, url, cuerpo, clave, conToken }) {
  const partes = [`curl -X ${metodo}`, `'${url}'`];
  if (conToken) partes.push("-H 'Authorization: Bearer $TOKEN'");
  if (clave) partes.push(`-H 'Idempotency-Key: ${clave}'`);
  if (cuerpo !== undefined) {
    partes.push("-H 'Content-Type: application/json'");
    partes.push(`-d '${JSON.stringify(cuerpo).replaceAll("'", "'\\''")}'`);
  }
  return partes.join(' ');
}

export function suscribirRegistro(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

export function pedidosRegistrados() {
  return registro;
}

function anotar(entrada) {
  registro.unshift(entrada);
  if (registro.length > 100) registro.pop();
  for (const oyente of oyentes) oyente(entrada);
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
  const url = `${config[servicio]}${ruta}`;
  const encabezados = {};
  if (token) encabezados.Authorization = `Bearer ${token}`;
  if (clave) encabezados['Idempotency-Key'] = clave;
  if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';

  const inicio = performance.now();
  const entrada = { hora: new Date(), servicio, metodo, ruta, url, cuerpo, clave: clave ?? null, token };
  let respuesta;
  try {
    respuesta = await fetch(url, { method: metodo, headers: encabezados, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  } catch {
    anotar({ ...entrada, estado: 0, ms: Math.round(performance.now() - inicio), datos: null, idCorrelacion: null });
    throw new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: `No hay conexión con ${servicio}` });
  }
  const datos = await leerRespuesta(respuesta);
  const idCorrelacion = datos?.error?.idCorrelacion ?? respuesta.headers.get('X-Request-Id');
  anotar({ ...entrada, estado: respuesta.status, ms: Math.round(performance.now() - inicio), datos, idCorrelacion });

  if (!respuesta.ok) {
    throw new ErrorApi({
      estado: respuesta.status,
      codigo: datos?.error?.codigo ?? 'ERROR',
      mensaje: datos?.error?.mensaje ?? `Respuesta ${respuesta.status}`,
      idCorrelacion,
      detalles: datos?.error?.detalles,
      retryAfter: respuesta.headers.get('Retry-After'),
    });
  }
  return datos;
}

export function reintentar(entrada) {
  return pedir(entrada.servicio, entrada.metodo, entrada.ruta, {
    cuerpo: entrada.cuerpo,
    token: entrada.token,
    clave: entrada.clave ?? undefined,
  });
}
