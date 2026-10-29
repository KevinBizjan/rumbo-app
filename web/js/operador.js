import { nuevaClave, pedir } from './api.js';
import { cortarId, hace, precio, ETIQUETA_ESTADO } from './formato.js';
import { crearMapa } from './mapa.js';
import { exigirRol } from './sesion.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, insignia, seccion, tabla } from './ui.js';

const sesion = exigirRol('operador');
const { token } = sesion ?? {};
const ESTADOS_NO_TERMINALES = ['programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso'];
const REFRESCO_MS = 3000;

const principal = document.querySelector('main');

async function arrancar() {
  iniciarPagina(sesion);
  const aviso = crearAviso();
  const motivo = campo('Motivo para cancelar (obligatorio)', { type: 'text', maxlength: 500 });
  const filtro = el('select', { onchange: () => refrescar() }, el('option', { value: '' }, 'Todos'),
    ...ESTADOS_NO_TERMINALES.map((estado) => el('option', { value: estado }, ETIQUETA_ESTADO[estado])));
  const contenedorTabla = el('div', {});
  const contenedorMapa = el('div', {});
  const mapa = crearMapa(contenedorMapa);

  async function cancelar(viaje) {
    const cancelado = await conAviso(aviso, () => pedir('trips', 'POST', `/viajes/${viaje.id}/cancelar`, {
      token, cuerpo: { motivo: motivo.entrada.value.trim() }, clave: nuevaClave(),
    }));
    if (cancelado) aviso.ok(`Viaje ${cortarId(viaje.id)} cancelado`);
    await refrescar();
  }

  function dibujar(viajes) {
    const filas = viajes.map((viaje) => [
      cortarId(viaje.id),
      insignia(viaje.estado, ETIQUETA_ESTADO[viaje.estado]),
      precio(viaje.precioEstimadoCent),
      viaje.programadoPara ? new Date(viaje.programadoPara).toLocaleString('es-AR') : hace(viaje.creadoEn),
      el('button', { type: 'button', class: 'peligro', onclick: () => cancelar(viaje) }, 'Cancelar'),
    ]);
    contenedorTabla.replaceChildren(viajes.length === 0 ? el('p', {}, 'No hay viajes en curso.') : tabla(['Viaje', 'Estado', 'Estimado', 'Pedido', ''], filas));
    mapa.dibujar({
      puntos: viajes.flatMap((viaje) => [
        { ...viaje.origen, tipo: viaje.estado, etiqueta: cortarId(viaje.id) },
        { ...viaje.destino, tipo: 'destino' },
      ]),
    });
  }

  async function refrescar() {
    const consulta = filtro.value === '' ? '' : `?estado=${filtro.value}`;
    const respuesta = await conAviso(aviso, () => pedir('trips', 'GET', `/operador/viajes${consulta}`, { token }));
    if (respuesta) dibujar(respuesta.items);
  }

  principal.append(
    seccion('Viajes en curso', el('label', {}, 'Estado', filtro), motivo.fila, aviso.elemento, contenedorTabla),
    seccion('Mapa', contenedorMapa),
  );
  await refrescar();
  setInterval(refrescar, REFRESCO_MS);
}

if (sesion) arrancar();
