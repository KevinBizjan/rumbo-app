import { ErrorApi, nuevaClave, pedir } from './api.js';
import { config } from './config.js';
import { cortarId, hora, precio, segundosHasta, ETIQUETA_ESTADO } from './formato.js';
import { CENTRO, DESTINO_DE_PRUEBA, desplazar } from './puntos.js';
import { leerSesion } from './sesion.js';
import { seguirViaje } from './sse.js';
import { conAviso, crearAviso, el, iniciarPagina, insignia, mensajeDeError, seccion } from './ui.js';

const CLAVE_DE_CACHE = 'rumbo.escenario';
const REFRESCO_MS = 1000;
const UBICACION_MS = 5000;

const ACTORES = [
  { email: 'pasajero1@rumbo.test', rol: 'pasajero', etiqueta: 'Pasajero 1' },
  { email: 'chofer1@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 1', norteM: 100 },
  { email: 'chofer2@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 2', norteM: 300 },
  { email: 'chofer3@rumbo.test', rol: 'chofer', etiqueta: 'Chofer 3', norteM: 500 },
];

const principal = document.querySelector('main');
const resultados = el('ul', {});
const estado = { viajeId: null, seguidor: null, linea: [] };

function leerCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_DE_CACHE) ?? '{}');
  } catch {
    return {};
  }
}

async function iniciarSesionDe(actor, usuariosDemo) {
  const cache = leerCache();
  const guardada = cache[actor.email];
  if (guardada && new Date(guardada.expiraEn).getTime() > Date.now()) return guardada;
  const sesion = await pedir('identity', 'POST', '/auth/login', { cuerpo: { email: actor.email, password: usuariosDemo.find((usuario) => usuario.email === actor.email).password } });
  sessionStorage.setItem(CLAVE_DE_CACHE, JSON.stringify({ ...cache, [actor.email]: sesion }));
  return sesion;
}

async function intentar(accion) {
  try {
    const datos = await accion();
    return { estado: 200, resumen: 'ok', datos };
  } catch (error) {
    if (error instanceof ErrorApi) return { estado: error.estado, resumen: error.codigo, datos: null };
    throw error;
  }
}

function anotarResultado(texto) {
  resultados.prepend(el('li', {}, `${hora(new Date())} ${texto}`));
}

function panelDePasajero(actor, aviso) {
  const titulo = el('p', {}, 'Sin viaje');
  const linea = el('ul', { class: 'linea-de-tiempo' });
  const conexion = el('span', {}, '');

  function dibujar() {
    const ultimo = estado.linea.at(-1);
    titulo.replaceChildren(estado.viajeId ? `Viaje ${cortarId(estado.viajeId)} ` : 'Sin viaje', ultimo ? insignia(ultimo.estado, ETIQUETA_ESTADO[ultimo.estado]) : '');
    linea.replaceChildren(...estado.linea.map((paso) => el('li', {}, `${hora(paso.instante)} ${ETIQUETA_ESTADO[paso.estado]}`)));
  }

  function alEstado(evento) {
    if (estado.linea.at(-1)?.estado !== evento.estado) estado.linea.push({ estado: evento.estado, instante: new Date() });
    dibujar();
  }

  async function pedirViaje() {
    const viaje = await conAviso(aviso, () => pedir('trips', 'POST', '/viajes', {
      token: actor.sesion.token, cuerpo: { origen: CENTRO, destino: DESTINO_DE_PRUEBA }, clave: nuevaClave(),
    }));
    if (!viaje) return;
    estado.seguidor?.detener();
    Object.assign(estado, { viajeId: viaje.id, linea: [] });
    estado.seguidor = seguirViaje({ viajeId: viaje.id, token: actor.sesion.token, alEstado, alPosicion: () => undefined, alConexion: (valor) => { conexion.textContent = valor; } });
    anotarResultado(`${actor.etiqueta} pidió el viaje ${cortarId(viaje.id)} (${ETIQUETA_ESTADO[viaje.estado]})`);
  }

  async function cancelar() {
    if (!estado.viajeId) return;
    const resultado = await intentar(() => pedir('trips', 'POST', `/viajes/${estado.viajeId}/cancelar`, { token: actor.sesion.token, cuerpo: {}, clave: nuevaClave() }));
    anotarResultado(`${actor.etiqueta} cancela: ${resultado.estado} ${resultado.resumen}`);
  }

  const tarjeta = seccion(actor.etiqueta, titulo, el('p', {}, 'Conexión en vivo: ', conexion), linea,
    el('button', { type: 'button', class: 'principal', onclick: pedirViaje }, 'Pedir viaje'),
    el('button', { type: 'button', class: 'peligro', onclick: cancelar }, 'Cancelar viaje'));
  return { tarjeta };
}

function panelDeChofer(actor) {
  const lista = el('div', {});
  const cuentas = new Map();
  const interruptor = el('button', { type: 'button', onclick: () => alternarApp() }, 'Cerrar app');
  const titulo = el('p', {}, 'App abierta');
  let firma = null;
  actor.abierta = true;
  actor.ofertas = [];

  function alternarApp() {
    actor.abierta = !actor.abierta;
    interruptor.textContent = actor.abierta ? 'Cerrar app' : 'Abrir app';
    titulo.textContent = actor.abierta ? 'App abierta' : 'App cerrada: no consulta ofertas ni envía ubicación';
  }

  async function aceptar(viajeId) {
    const resultado = await intentar(() => pedir('trips', 'POST', `/viajes/${viajeId}/aceptar`, { token: actor.sesion.token, clave: nuevaClave() }));
    anotarResultado(`${actor.etiqueta} acepta ${cortarId(viajeId)}: ${resultado.estado} ${resultado.resumen}`);
    return resultado;
  }

  function dibujar() {
    const nueva = actor.ofertas.map((oferta) => oferta.viajeId).join();
    if (nueva !== firma) {
      firma = nueva;
      cuentas.clear();
      lista.replaceChildren(...actor.ofertas.map((oferta) => {
        const cuenta = el('span', {});
        cuentas.set(oferta.viajeId, cuenta);
        return el('div', { class: 'fila' }, el('span', {}, `Viaje ${cortarId(oferta.viajeId)} ${precio(oferta.precioEstimadoCent)}, `), cuenta,
          el('button', { type: 'button', class: 'principal', onclick: () => aceptar(oferta.viajeId) }, 'Aceptar'));
      }));
      if (actor.ofertas.length === 0) lista.replaceChildren(el('p', {}, 'Sin ofertas'));
    }
    for (const oferta of actor.ofertas) cuentas.get(oferta.viajeId).textContent = `vence en ${segundosHasta(oferta.venceEn)} s`;
  }

  async function refrescar() {
    if (!actor.abierta || !actor.sesion) return;
    const respuesta = await pedir('trips', 'GET', '/choferes/yo/ofertas', { token: actor.sesion.token }).catch(() => null);
    if (respuesta) actor.ofertas = respuesta.items;
    dibujar();
  }

  const tarjeta = seccion(actor.etiqueta, titulo, lista, interruptor);
  return { tarjeta, refrescar, dibujar, aceptar };
}

async function prepararChofer(actor) {
  const posicion = desplazar(CENTRO, { nortM: actor.norteM, esteM: 0 });
  actor.posicion = posicion;
  await pedir('trips', 'PUT', '/choferes/yo/disponibilidad', { token: actor.sesion.token, cuerpo: { disponible: true } });
  await pedir('location', 'POST', '/ubicaciones', { token: actor.sesion.token, cuerpo: posicion });
}

async function arrancar() {
  iniciarPagina(leerSesion());
  const aviso = crearAviso();
  if (!config.MODO_DEMO) {
    principal.append(seccion('Escenario', el('p', {}, 'Esta pantalla usa los usuarios del seed y solo funciona con MODO_DEMO en config.js.')));
    return;
  }

  const paneles = ACTORES.map((actor) => (actor.rol === 'pasajero' ? panelDePasajero(actor, aviso) : panelDeChofer(actor)));
  const choferes = ACTORES.filter((actor) => actor.rol === 'chofer');
  const panelesDeChofer = paneles.filter((panel) => panel.refrescar);
  const pasajero = ACTORES[0];

  async function preparar() {
    const respuesta = await conAviso(aviso, async () => {
      const { usuariosDemo } = await import('./usuarios-demo.js');
      for (const actor of ACTORES) actor.sesion = await iniciarSesionDe(actor, usuariosDemo);
      await Promise.all(choferes.map(prepararChofer));
      return true;
    });
    if (respuesta) aviso.ok('Sesiones iniciadas y choferes disponibles cerca del origen');
  }

  async function aceptarALaVez() {
    if (!estado.viajeId) return aviso.ok('Primero pedí un viaje');
    const resultados = await Promise.all(panelesDeChofer.map((panel) => panel.aceptar(estado.viajeId)));
    const ganadores = resultados.filter((resultado) => resultado.estado === 200).length;
    anotarResultado(`Aceptar a la vez: ${ganadores} gana, ${resultados.length - ganadores} pierden`);
  }

  async function cancelarYAceptar() {
    if (!estado.viajeId) return aviso.ok('Primero pedí un viaje');
    const [cancelacion, aceptacion] = await Promise.all([
      intentar(() => pedir('trips', 'POST', `/viajes/${estado.viajeId}/cancelar`, { token: pasajero.sesion.token, cuerpo: {}, clave: nuevaClave() })),
      panelesDeChofer[0].aceptar(estado.viajeId),
    ]);
    const final = await pedir('trips', 'GET', `/viajes/${estado.viajeId}`, { token: pasajero.sesion.token }).catch(() => null);
    anotarResultado(`Cancelar y aceptar: cancelar ${cancelacion.estado} ${cancelacion.resumen}, aceptar ${aceptacion.estado} ${aceptacion.resumen}, estado final ${final?.estado ?? '?'}`);
  }

  async function mantenerUbicaciones() {
    for (const actor of choferes.filter((candidato) => candidato.abierta && candidato.sesion)) {
      await pedir('location', 'POST', '/ubicaciones', { token: actor.sesion.token, cuerpo: actor.posicion }).catch(() => null);
    }
  }

  principal.append(
    seccion('Escenario: un pasajero y tres choferes',
      el('p', {}, 'Para la demo 4 usá OLEADA_TAMANO=1 y OFERTA_TTL_S=10 en .env y reiniciá trips.'),
      el('button', { type: 'button', class: 'principal', onclick: preparar }, 'Preparar'),
      el('button', { type: 'button', onclick: aceptarALaVez }, 'Aceptar a la vez'),
      el('button', { type: 'button', onclick: cancelarYAceptar }, 'Cancelar y aceptar a la vez'),
      aviso.elemento),
    el('div', { class: 'rejilla' }, ...paneles.map((panel) => panel.tarjeta)),
    seccion('Resultados', resultados),
  );
  setInterval(() => Promise.all(panelesDeChofer.map((panel) => panel.refrescar())), REFRESCO_MS);
  setInterval(() => panelesDeChofer.forEach((panel) => panel.dibujar()), 500);
  setInterval(mantenerUbicaciones, UBICACION_MS);
}

arrancar().catch((error) => {
  principal.append(el('p', { class: 'aviso error' }, mensajeDeError(error)));
});
