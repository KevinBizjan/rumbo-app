import { nuevaClave, pedir } from './api.js';
import { cortarId, precio, segundosHasta, ETIQUETA_ESTADO } from './formato.js';
import { crearMapa } from './mapa.js';
import { acercar, CENTRO, desplazar, entradaDePunto } from './puntos.js';
import { exigirRol } from './sesion.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, insignia, seccion } from './ui.js';

const sesion = exigirRol('chofer');
const { token } = sesion ?? {};
const INTERVALO_UBICACION_MS = 2000;
const PASO_HACIA_EL_DESTINO = 0.15;
const ESTADOS_ACTIVOS = new Set(['asignado', 'chofer_en_camino', 'en_curso']);

const principal = document.querySelector('main');
const actual = { posicion: { ...CENTRO }, ofertas: [], viaje: null, temporizadorUbicacion: null };

function panelDelPerfil(alCambiarDisponibilidad) {
  const nombre = campo('Nombre', { type: 'text', maxlength: 100, required: true });
  const patente = campo('Patente', { type: 'text', maxlength: 20, required: true });
  const modelo = campo('Modelo', { type: 'text', maxlength: 100, required: true });
  const estado = el('p', {}, 'Cargá el perfil para ver si estás habilitado.');
  const aviso = crearAviso();

  function mostrar(chofer) {
    estado.replaceChildren(`Habilitado: ${chofer.habilitado ? 'sí' : 'no'}. Disponible: ${chofer.disponible ? 'sí' : 'no'}.`);
  }

  async function guardarPerfil(evento) {
    evento.preventDefault();
    const cuerpo = { nombre: nombre.entrada.value.trim(), patente: patente.entrada.value.trim(), modelo: modelo.entrada.value.trim() };
    const chofer = await conAviso(aviso, () => pedir('trips', 'PUT', '/choferes/yo/perfil', { token, cuerpo }));
    if (chofer) {
      aviso.ok('Perfil guardado');
      mostrar(chofer);
    }
  }

  async function disponibilidad(disponible) {
    const chofer = await conAviso(aviso, () => pedir('trips', 'PUT', '/choferes/yo/disponibilidad', { token, cuerpo: { disponible } }));
    if (chofer) {
      aviso.ok(disponible ? 'Estás disponible y enviando tu ubicación' : 'Ya no estás disponible');
      mostrar(chofer);
      alCambiarDisponibilidad(disponible);
    }
  }

  return seccion('Perfil del vehículo y disponibilidad',
    el('form', { onsubmit: guardarPerfil }, nombre.fila, patente.fila, modelo.fila, el('button', { type: 'submit' }, 'Guardar perfil')),
    estado,
    el('button', { type: 'button', class: 'principal', onclick: () => disponibilidad(true) }, 'Ponerme disponible'),
    el('button', { type: 'button', onclick: () => disponibilidad(false) }, 'No disponible'),
    aviso.elemento);
}

function panelDeUbicacion(alMover) {
  const punto = entradaDePunto('Estoy en', 'centro', () => {
    leerPosicion();
    alMover();
  });
  const casilla = el('input', { type: 'checkbox', onchange: (evento) => enviarPeriodicamente(evento.target.checked) });
  const aviso = crearAviso();

  function leerPosicion() {
    actual.posicion = punto.leer();
  }

  function escribirPosicion() {
    punto.escribir(actual.posicion);
  }

  async function enviar() {
    leerPosicion();
    await conAviso(aviso, async () => {
      await pedir('location', 'POST', '/ubicaciones', { token, cuerpo: actual.posicion });
      aviso.ok('Ubicación enviada');
    });
    alMover();
  }

  function ponerAlAzar() {
    const aleatorio = () => Math.round((Math.random() - 0.5) * 1600);
    actual.posicion = desplazar(CENTRO, { nortM: aleatorio(), esteM: aleatorio() });
    escribirPosicion();
    alMover();
  }

  function destinoActual() {
    if (!actual.viaje) return null;
    return actual.viaje.estado === 'en_curso' ? actual.viaje.destino : actual.viaje.origen;
  }

  async function paso() {
    leerPosicion();
    const destino = destinoActual();
    if (destino) actual.posicion = acercar(actual.posicion, destino, PASO_HACIA_EL_DESTINO);
    escribirPosicion();
    await enviar();
  }

  function enviarPeriodicamente(activo) {
    clearInterval(actual.temporizadorUbicacion);
    casilla.checked = activo;
    if (!activo) return;
    actual.temporizadorUbicacion = setInterval(paso, INTERVALO_UBICACION_MS);
    enviar();
  }

  const tarjeta = seccion('Ubicación',
    punto.lugar,
    el('details', {}, el('summary', {}, 'Coordenadas exactas'), punto.coordenadas),
    el('button', { type: 'button', onclick: ponerAlAzar }, 'Punto al azar cerca del centro'),
    el('button', { type: 'button', class: 'principal', onclick: enviar }, 'Enviar ahora'),
    el('label', { class: 'casilla' }, casilla, 'Enviar mi ubicación cada 2 s (avanza hacia el origen o destino del viaje)'),
    aviso.elemento);

  return { tarjeta, enviarPeriodicamente };
}

function panelDeOfertas(alCambiar) {
  const lista = el('div', {});
  const aviso = crearAviso();
  const cuentas = new Map();
  let firma = null;

  async function aceptar(viajeId) {
    const viaje = await conAviso(aviso, () => pedir('trips', 'POST', `/viajes/${viajeId}/aceptar`, { token, clave: nuevaClave() }));
    if (viaje) {
      aviso.ok(`Aceptaste el viaje ${cortarId(viaje.id)}`);
      actual.viaje = viaje;
    }
    await alCambiar();
  }

  function actualizarCuentas() {
    for (const oferta of actual.ofertas) cuentas.get(oferta.viajeId).textContent = `vence en ${segundosHasta(oferta.venceEn)} s`;
  }

  function dibujar() {
    const nueva = actual.ofertas.map((oferta) => oferta.viajeId).join();
    if (nueva !== firma) {
      firma = nueva;
      cuentas.clear();
      lista.replaceChildren(...actual.ofertas.map((oferta) => {
        const cuenta = el('span', {});
        cuentas.set(oferta.viajeId, cuenta);
        return el('div', { class: 'fila' },
          el('span', {}, `Viaje ${cortarId(oferta.viajeId)} por ${precio(oferta.precioEstimadoCent)}, `), cuenta,
          el('button', { type: 'button', class: 'principal', onclick: () => aceptar(oferta.viajeId) }, 'Aceptar'));
      }));
      if (actual.ofertas.length === 0) lista.replaceChildren(el('p', {}, 'Sin ofertas por ahora.'));
    }
    actualizarCuentas();
  }

  return { tarjeta: seccion('Ofertas', lista, aviso.elemento), dibujar };
}

function panelDelViaje(alCambiar) {
  const detalle = el('div', {});
  const motivo = campo('Motivo de la cancelación', { type: 'text', maxlength: 500 });
  const aviso = crearAviso();

  async function accion(ruta, { conClave = false, cuerpo } = {}) {
    if (!actual.viaje) return;
    const viaje = await conAviso(aviso, () => pedir('trips', 'POST', `/viajes/${actual.viaje.id}/${ruta}`, {
      token, cuerpo, clave: conClave ? nuevaClave() : undefined,
    }));
    if (viaje) {
      actual.viaje = ESTADOS_ACTIVOS.has(viaje.estado) ? viaje : null;
      aviso.ok(ETIQUETA_ESTADO[viaje.estado]);
    }
    await alCambiar();
  }

  const botones = el('div', {},
    el('button', { type: 'button', onclick: () => accion('en-camino') }, 'En camino'),
    el('button', { type: 'button', onclick: () => accion('iniciar') }, 'Iniciar'),
    el('button', { type: 'button', class: 'principal', onclick: () => accion('finalizar', { conClave: true }) }, 'Finalizar'),
    el('button', {
      type: 'button',
      class: 'peligro',
      onclick: () => accion('cancelar', { conClave: true, cuerpo: { motivo: motivo.entrada.value.trim() } }),
    }, 'Cancelar'));

  function dibujar() {
    const viaje = actual.viaje;
    detalle.replaceChildren(viaje
      ? el('p', {}, `Viaje ${cortarId(viaje.id)} `, insignia(viaje.estado, ETIQUETA_ESTADO[viaje.estado]), ` ${precio(viaje.precioEstimadoCent)}`)
      : el('p', {}, 'No tenés un viaje asignado.'));
  }

  return { tarjeta: seccion('Viaje actual', detalle, botones, motivo.fila, aviso.elemento), dibujar };
}

function panelDelMapa() {
  const contenedor = el('div', {});
  const mapa = crearMapa(contenedor);
  function dibujar() {
    const puntos = [{ ...actual.posicion, tipo: 'chofer', etiqueta: 'yo' }];
    const destino = actual.viaje ?? actual.ofertas[0];
    if (destino) puntos.push({ ...destino.origen, tipo: 'origen', etiqueta: 'origen' }, { ...destino.destino, tipo: 'destino', etiqueta: 'destino' });
    mapa.dibujar({ puntos });
  }
  return { tarjeta: seccion('Mapa', contenedor), dibujar };
}

async function arrancar() {
  iniciarPagina(sesion);
  const mapa = panelDelMapa();

  async function refrescar() {
    const [respuestaOfertas, respuestaViajes] = await Promise.all([
      pedir('trips', 'GET', '/choferes/yo/ofertas', { token }).catch(() => null),
      pedir('trips', 'GET', '/viajes?limite=10', { token }).catch(() => null),
    ]);
    if (respuestaOfertas) actual.ofertas = respuestaOfertas.items;
    if (respuestaViajes) actual.viaje = respuestaViajes.items.find((viaje) => ESTADOS_ACTIVOS.has(viaje.estado)) ?? null;
    ofertas.dibujar();
    viaje.dibujar();
    mapa.dibujar();
  }

  const ofertas = panelDeOfertas(refrescar);
  const viaje = panelDelViaje(refrescar);
  const ubicacion = panelDeUbicacion(() => mapa.dibujar());
  principal.append(panelDelPerfil(ubicacion.enviarPeriodicamente), ubicacion.tarjeta, ofertas.tarjeta, viaje.tarjeta, mapa.tarjeta);
  await refrescar();
  setInterval(refrescar, 2000);
  setInterval(() => ofertas.dibujar(), 500);
}

if (sesion) arrancar();
