import { nuevaClave, pedir } from './api.js';
import { cortarId, distancia, duracion, hace, hora, precio, ETIQUETA_ESTADO } from './formato.js';
import { crearMapa } from './mapa.js';
import { formularioDePuntos } from './puntos.js';
import { exigirRol } from './sesion.js';
import { esTerminal, seguirViaje } from './sse.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, insignia, seccion } from './ui.js';

const sesion = exigirRol('pasajero');
const { token } = sesion ?? {};
const ESTADOS_CON_CHOFER = new Set(['asignado', 'chofer_en_camino', 'en_curso']);
const ETIQUETA_CONEXION = { conectada: 'conectado', reconectando: 'reconectando', cerrada: 'sin conexión en vivo' };

const actual = { viaje: null, linea: [], estela: [], chofer: null, seguidor: null };

const principal = document.querySelector('main');

function panelDePedido() {
  const puntos = formularioDePuntos();
  const programadoPara = el('input', { type: 'datetime-local' });
  const resultado = el('p', {});
  const aviso = crearAviso();

  async function estimar() {
    const estimacion = await conAviso(aviso, () => pedir('trips', 'POST', '/viajes/estimacion', { token, cuerpo: puntos.leer() }));
    if (!estimacion) return;
    aviso.limpiar();
    resultado.textContent = `${distancia(estimacion.distanciaM)}, ${duracion(estimacion.duracionS)}, precio estimado ${precio(estimacion.precioEstimadoCent)}`;
  }

  async function crear(ruta, cuerpo) {
    const viaje = await conAviso(aviso, () => pedir('trips', 'POST', ruta, { token, cuerpo, clave: nuevaClave() }));
    if (!viaje) return;
    aviso.ok(`Viaje ${cortarId(viaje.id)} creado: ${ETIQUETA_ESTADO[viaje.estado]}`);
    seguir(viaje);
    await cargarHistorial();
  }

  function agendar() {
    if (programadoPara.value === '') {
      aviso.ok('Elegí la fecha y hora del viaje agendado');
      return;
    }
    return crear('/viajes/programados', { ...puntos.leer(), programadoPara: new Date(programadoPara.value).toISOString() });
  }

  function adelantar(minutos) {
    const fecha = new Date(Date.now() + minutos * 60_000);
    fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
    programadoPara.value = fecha.toISOString().slice(0, 16);
  }

  return seccion('Pedir un viaje',
    puntos.elemento,
    el('button', { type: 'button', onclick: estimar }, 'Estimar'),
    el('button', { type: 'button', class: 'principal', onclick: () => crear('/viajes', puntos.leer()) }, 'Pedir ahora'),
    resultado,
    aviso.elemento,
    el('div', { class: 'fila' },
      el('label', {}, 'Agendar para', programadoPara),
      el('button', { type: 'button', onclick: () => adelantar(5) }, '+5 min'),
      el('button', { type: 'button', onclick: () => adelantar(65) }, '+65 min'),
      el('button', { type: 'button', onclick: agendar }, 'Agendar')));
}

function panelDelViaje() {
  const titulo = el('p', {}, 'Todavía no hay un viaje en curso.');
  const detalle = el('div', {});
  const linea = el('ul', { class: 'linea-de-tiempo' });
  const conexion = el('span', {}, '');
  const contenedorMapa = el('div', {});
  const mapa = crearMapa(contenedorMapa);
  const motivo = campo('Motivo (opcional)', { type: 'text', maxlength: 500 });
  const aviso = crearAviso();
  const botonCancelar = el('button', { type: 'button', class: 'peligro', onclick: cancelar, disabled: true }, 'Cancelar viaje');

  async function cancelar() {
    if (!actual.viaje) return;
    const cuerpo = motivo.entrada.value.trim() === '' ? {} : { motivo: motivo.entrada.value.trim() };
    const viaje = await conAviso(aviso, () => pedir('trips', 'POST', `/viajes/${actual.viaje.id}/cancelar`, { token, cuerpo, clave: nuevaClave() }));
    if (viaje) aviso.ok('Viaje cancelado');
  }

  function cortarConexion() {
    actual.seguidor?.cortar();
  }

  const tarjeta = seccion('Mi viaje', titulo, detalle, el('p', {}, 'Conexión en vivo: ', conexion,
    ' ', el('button', { type: 'button', onclick: cortarConexion }, 'Cortar conexión')),
  contenedorMapa, el('h2', {}, 'Línea de tiempo'), linea, motivo.fila,
  botonCancelar, aviso.elemento);

  function dibujar() {
    linea.replaceChildren(...actual.linea.map((paso) => el('li', {}, `${hora(paso.instante)} ${ETIQUETA_ESTADO[paso.estado] ?? paso.estado}`)));
    const viaje = actual.viaje;
    botonCancelar.disabled = !viaje || esTerminal(viaje.estado);
    if (!viaje) return;
    titulo.replaceChildren(`Viaje ${cortarId(viaje.id)} `, insignia(viaje.estado, ETIQUETA_ESTADO[viaje.estado]));
    const filas = [`Precio estimado ${precio(viaje.precioEstimadoCent)}`];
    if (viaje.programadoPara) filas.push(`Programado para ${new Date(viaje.programadoPara).toLocaleString('es-AR')}`);
    if (viaje.precioFinalCent !== null) {
      filas.push(`Precio final ${precio(viaje.precioFinalCent)} (base: ${viaje.baseTarifaFinal === 'recorrido_real' ? 'recorrido real' : 'estimación'})`);
    }
    if (actual.chofer) filas.push(`Chofer ${actual.chofer.nombre}, ${actual.chofer.modelo} ${actual.chofer.patente}`);
    if (viaje.estado === 'sin_choferes_disponibles') filas.push('Ningún chofer disponible, cercano y con ubicación reciente aceptó el viaje.');
    detalle.replaceChildren(...filas.map((fila) => el('div', {}, fila)));
    const puntos = [{ ...viaje.origen, tipo: 'origen', etiqueta: 'origen' }, { ...viaje.destino, tipo: 'destino', etiqueta: 'destino' }];
    const posicion = actual.estela.at(-1);
    if (posicion) puntos.push({ ...posicion, tipo: 'chofer', etiqueta: 'chofer' });
    mapa.dibujar({ puntos, estela: actual.estela });
  }

  return { tarjeta, dibujar, conexion };
}

const panelPedido = panelDePedido();
const panelViaje = panelDelViaje();

async function actualizarSeguimiento(viajeId) {
  const seguimiento = await pedir('trips', 'GET', `/viajes/${viajeId}/seguimiento`, { token }).catch(() => null);
  actual.chofer = seguimiento?.chofer ?? null;
  const posicion = seguimiento?.chofer?.posicion;
  if (posicion && actual.estela.length === 0) actual.estela.push({ lat: posicion.lat, lng: posicion.lng });
  panelViaje.dibujar();
}

async function alEstado(evento) {
  if (actual.linea.at(-1)?.estado !== evento.estado) actual.linea.push({ estado: evento.estado, instante: new Date() });
  actual.viaje = await pedir('trips', 'GET', `/viajes/${evento.viajeId}`, { token }).catch(() => actual.viaje);
  if (ESTADOS_CON_CHOFER.has(evento.estado)) await actualizarSeguimiento(evento.viajeId);
  panelViaje.dibujar();
  if (esTerminal(evento.estado)) seguirElActivo(await cargarHistorial());
}

function alPosicion(posicion) {
  actual.estela.push({ lat: posicion.lat, lng: posicion.lng });
  panelViaje.dibujar();
}

function alConexion(estado) {
  panelViaje.conexion.textContent = ETIQUETA_CONEXION[estado];
}

function seguir(viaje) {
  actual.seguidor?.detener();
  Object.assign(actual, { viaje, linea: [], estela: [], chofer: null });
  panelViaje.dibujar();
  actual.seguidor = seguirViaje({ viajeId: viaje.id, token, alEstado, alPosicion, alConexion });
}

function seguirElActivo(viajes) {
  const activo = viajes?.find((viaje) => !esTerminal(viaje.estado));
  if (activo && activo.id !== actual.viaje?.id) seguir(activo);
}

const historial = el('div', {});
const avisoHistorial = crearAviso();
let siguiente = null;

async function cargarHistorial({ mas = false } = {}) {
  const ruta = mas && siguiente ? `/viajes?limite=10&desde=${encodeURIComponent(siguiente)}` : '/viajes?limite=10';
  const pagina = await conAviso(avisoHistorial, () => pedir('trips', 'GET', ruta, { token }));
  if (!pagina) return;
  siguiente = pagina.siguiente;
  const filas = pagina.items.map((viaje) => el('tr', {},
    el('td', {}, cortarId(viaje.id)), el('td', {}, insignia(viaje.estado, ETIQUETA_ESTADO[viaje.estado])),
    el('td', {}, precio(viaje.precioFinalCent ?? viaje.precioEstimadoCent)), el('td', {}, hace(viaje.creadoEn)),
    el('td', {}, el('button', { type: 'button', onclick: () => seguir(viaje) }, 'Ver'))));
  if (!mas) historial.replaceChildren();
  historial.append(el('table', {}, el('tbody', {}, ...filas)));
  return pagina.items;
}

const listaNotificaciones = el('ul', {});
const avisoNotificaciones = crearAviso();

async function cargarNotificaciones() {
  const respuesta = await conAviso(avisoNotificaciones, () => pedir('trips', 'GET', '/notificaciones', { token }));
  if (!respuesta) return;
  listaNotificaciones.replaceChildren(...respuesta.items.map((nota) => el('li', {}, `${hace(nota.creadoEn)}: ${nota.mensaje}`)));
  if (respuesta.items.length === 0) listaNotificaciones.replaceChildren(el('li', {}, 'Sin notificaciones'));
}

function panelDeConsultaAjena() {
  const id = campo('Id de un viaje', { type: 'text', maxlength: 36 });
  const resultado = el('pre', {}, '');
  async function consultar() {
    try {
      const datos = await pedir('trips', 'GET', `/viajes/${id.entrada.value.trim()}/seguimiento`, { token });
      resultado.textContent = JSON.stringify(datos, null, 2);
    } catch (error) {
      resultado.textContent = `${error.estado} ${error.codigo}`;
    }
  }
  return seccion('Consultar el seguimiento de un viaje por id', id.fila,
    el('button', { type: 'button', onclick: consultar }, 'Consultar'), resultado);
}

async function arrancar() {
  iniciarPagina(sesion);
  principal.prepend(panelPedido, panelViaje.tarjeta);
  principal.append(
    seccion('Historial', avisoHistorial.elemento, historial, el('button', { type: 'button', onclick: () => cargarHistorial({ mas: true }) }, 'Más viejos')),
    seccion('Notificaciones', avisoNotificaciones.elemento, listaNotificaciones),
    panelDeConsultaAjena(),
  );
  seguirElActivo(await cargarHistorial());
  await cargarNotificaciones();
  setInterval(cargarNotificaciones, 5000);
}

if (sesion) arrancar();
