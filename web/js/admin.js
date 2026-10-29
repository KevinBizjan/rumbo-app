import { nuevaClave, pedir } from './api.js';
import { cortarId } from './formato.js';
import { crearMapa } from './mapa.js';
import { exigirRol } from './sesion.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, seccion, tabla } from './ui.js';

const sesion = exigirRol('administrador');
const { token } = sesion ?? {};
const CAMPOS_DE_TARIFA = [
  ['baseCent', 'Base (centavos)'],
  ['porKmCent', 'Por km (centavos)'],
  ['porMinCent', 'Por minuto (centavos)'],
  ['minimaCent', 'Mínima (centavos)'],
  ['distanciaMaxM', 'Distancia máxima (m)'],
];

const principal = document.querySelector('main');

function panelDeChoferes() {
  const contenedor = el('div', {});
  const aviso = crearAviso();

  async function cambiar(chofer, habilitado) {
    const actualizado = await conAviso(aviso, () => pedir('trips', 'PATCH', `/choferes/${chofer.id}/habilitacion`, { token, cuerpo: { habilitado } }));
    if (actualizado) await cargar();
  }

  async function cargar() {
    const respuesta = await conAviso(aviso, () => pedir('trips', 'GET', '/choferes', { token }));
    if (!respuesta) return;
    const filas = respuesta.items.map((chofer) => [
      chofer.nombre, chofer.patente, chofer.modelo, chofer.habilitado ? 'sí' : 'no', chofer.disponible ? 'sí' : 'no',
      el('button', { type: 'button', onclick: () => cambiar(chofer, !chofer.habilitado) }, chofer.habilitado ? 'Quitar habilitación' : 'Habilitar'),
    ]);
    contenedor.replaceChildren(tabla(['Nombre', 'Patente', 'Modelo', 'Habilitado', 'Disponible', ''], filas));
  }

  return { tarjeta: seccion('Choferes', aviso.elemento, contenedor), cargar };
}

function panelDeTarifa() {
  const aviso = crearAviso();
  const campos = Object.fromEntries(CAMPOS_DE_TARIFA.map(([nombre, etiqueta]) => [nombre, campo(etiqueta, { type: 'number', min: 0, step: 1, required: true })]));

  function mostrar(tarifa) {
    for (const [nombre] of CAMPOS_DE_TARIFA) campos[nombre].entrada.value = tarifa[nombre];
  }

  async function cargar() {
    const tarifa = await conAviso(aviso, () => pedir('trips', 'GET', '/admin/tarifa', { token }));
    if (tarifa) mostrar(tarifa);
  }

  async function guardar(evento) {
    evento.preventDefault();
    const cuerpo = Object.fromEntries(CAMPOS_DE_TARIFA.map(([nombre]) => [nombre, Number(campos[nombre].entrada.value)]));
    const tarifa = await conAviso(aviso, () => pedir('trips', 'PUT', '/admin/tarifa', { token, cuerpo }));
    if (tarifa) {
      mostrar(tarifa);
      aviso.ok('Tarifa guardada');
    }
  }

  const formulario = el('form', { onsubmit: guardar }, ...CAMPOS_DE_TARIFA.map(([nombre]) => campos[nombre].fila), el('button', { type: 'submit', class: 'principal' }, 'Guardar tarifa'));
  return { tarjeta: seccion('Tarifa', formulario, aviso.elemento), cargar };
}

function panelDeZonas() {
  const contenedor = el('div', {});
  const contenedorMapa = el('div', {});
  const mapa = crearMapa(contenedorMapa);
  const aviso = crearAviso();
  const vista = new Map();

  function redibujar() {
    mapa.dibujar({ zonas: [...vista.values()] });
  }

  async function guardar(id, cuerpo) {
    const zona = await conAviso(aviso, () => pedir('trips', 'PUT', `/admin/zonas/${id}`, { token, cuerpo }));
    if (zona) {
      aviso.ok(`Zona ${zona.nombre} guardada`);
      await cargar();
    }
  }

  function filaEditable(zona) {
    const nombre = campo('Nombre', { type: 'text', maxlength: 100, value: zona.nombre });
    const lat = campo('Centro lat', { type: 'number', step: 'any', value: zona.centro.lat });
    const lng = campo('Centro lng', { type: 'number', step: 'any', value: zona.centro.lng });
    const radio = campo('Radio (m)', { type: 'number', min: 1, step: 1, value: zona.radioM });
    const activa = el('input', { type: 'checkbox', checked: zona.activa });
    const leer = () => ({
      nombre: nombre.entrada.value.trim(),
      centro: { lat: Number(lat.entrada.value), lng: Number(lng.entrada.value) },
      radioM: Number(radio.entrada.value),
      activa: activa.checked,
    });
    const previsualizar = () => {
      vista.set(zona.id, { id: zona.id, ...leer() });
      redibujar();
    };
    for (const entrada of [nombre, lat, lng, radio]) entrada.entrada.addEventListener('input', previsualizar);
    activa.addEventListener('change', previsualizar);
    vista.set(zona.id, zona);
    return el('div', { class: 'fila' },
      nombre.fila, lat.fila, lng.fila, radio.fila, el('label', {}, 'Activa', activa),
      el('button', {
        type: 'button',
        onclick: () => guardar(zona.id, leer()),
      }, `Guardar ${cortarId(zona.id)}`));
  }

  async function cargar() {
    const respuesta = await conAviso(aviso, () => pedir('trips', 'GET', '/admin/zonas', { token }));
    if (!respuesta) return;
    vista.clear();
    contenedor.replaceChildren(...respuesta.items.map(filaEditable));
    redibujar();
  }

  function agregar() {
    const base = [...vista.values()][0]?.centro ?? { lat: -27.4512, lng: -58.9867 };
    const nueva = { id: nuevaClave(), nombre: 'Zona nueva', centro: base, radioM: 3000, activa: true };
    contenedor.append(filaEditable(nueva));
    redibujar();
  }

  return {
    tarjeta: seccion('Zonas', aviso.elemento, contenedor, el('button', { type: 'button', onclick: agregar }, 'Agregar zona'), contenedorMapa),
    cargar,
  };
}

async function arrancar() {
  iniciarPagina(sesion);
  const paneles = [panelDeChoferes(), panelDeTarifa(), panelDeZonas()];
  principal.append(...paneles.map((panel) => panel.tarjeta));
  await Promise.all(paneles.map((panel) => panel.cargar()));
}

if (sesion) arrancar();
