import { randomUUID } from 'node:crypto';
import { URL_BASE, USUARIOS, VIAJE } from '../datos.js';

const PREFIJO = { identity: '/api/identity', trips: '/api/trips', location: '/api/location' };
const MOTIVO_DE_LIMPIEZA = 'Limpieza de las pruebas e2e';
const sesiones = new Map();

export async function llamar(servicio, metodo, ruta, { token, cuerpo, conClave = false } = {}) {
  const encabezados = {};
  if (token) encabezados.Authorization = `Bearer ${token}`;
  if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';
  if (conClave) encabezados['Idempotency-Key'] = randomUUID();
  const respuesta = await fetch(`${URL_BASE}${PREFIJO[servicio]}${ruta}`, {
    method: metodo,
    headers: encabezados,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { estado: respuesta.status, cuerpo: texto === '' ? null : JSON.parse(texto) };
}

async function pedirOk(servicio, metodo, ruta, opciones) {
  const { estado, cuerpo } = await llamar(servicio, metodo, ruta, opciones);
  if (estado >= 400) throw new Error(`${metodo} ${ruta} respondió ${estado}: ${JSON.stringify(cuerpo)}`);
  return cuerpo;
}

// Un solo login por usuario y por corrida: la sesión se reutiliza en la API y en los navegadores.
export async function sesionDe(usuario) {
  if (!sesiones.has(usuario.email)) {
    const sesion = await pedirOk('identity', 'POST', '/auth/login', { cuerpo: { email: usuario.email, password: usuario.clave } });
    sesiones.set(usuario.email, sesion);
  }
  return sesiones.get(usuario.email);
}

const tokenDe = async (usuario) => (await sesionDe(usuario)).token;

export async function cambiarDisponibilidad(chofer, disponible) {
  await pedirOk('trips', 'PUT', '/choferes/yo/disponibilidad', { token: await tokenDe(chofer), cuerpo: { disponible } });
}

export async function dejarChoferListo(chofer, posicion = VIAJE.origen) {
  await cambiarDisponibilidad(chofer, true);
  await pedirOk('location', 'POST', '/ubicaciones', { token: await tokenDe(chofer), cuerpo: posicion });
}

export async function pedirViaje(pasajero, trayecto = VIAJE) {
  return pedirOk('trips', 'POST', '/viajes', { token: await tokenDe(pasajero), cuerpo: trayecto, conClave: true });
}

export async function verViaje(usuario, viajeId) {
  return llamar('trips', 'GET', `/viajes/${viajeId}`, { token: await tokenDe(usuario) });
}

export async function listarViajes(usuario, consulta = '') {
  const { items } = await pedirOk('trips', 'GET', `/viajes${consulta}`, { token: await tokenDe(usuario) });
  return items;
}

// Estado de partida y de llegada de cada prueba: ningún viaje abierto y ningún chofer disponible.
export async function dejarEnEstadoConocido() {
  const token = await tokenDe(USUARIOS.operador);
  const { items } = await pedirOk('trips', 'GET', '/operador/viajes', { token });
  for (const viaje of items) {
    await pedirOk('trips', 'POST', `/viajes/${viaje.id}/cancelar`, { token, cuerpo: { motivo: MOTIVO_DE_LIMPIEZA }, conClave: true });
  }
  for (const chofer of USUARIOS.choferes) await cambiarDisponibilidad(chofer, false);
}

// Igual que lib/formato.js del front: "$ 3.123,45".
export function precioEnPantalla(centavos) {
  const pesos = Math.trunc(centavos / 100).toLocaleString('es-AR');
  return `$ ${pesos},${String(centavos % 100).padStart(2, '0')}`;
}
