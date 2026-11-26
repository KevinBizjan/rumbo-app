import { computed, ref } from 'vue';
import { pedir } from '../lib/api.js';
import { contarNuevas } from '../lib/notificaciones.js';

const CLAVE = 'rumbo.notificaciones-vistas';
const REFRESCO_MS = 8000;

function leerVistas() {
  try {
    return Number(sessionStorage.getItem(CLAVE)) || Date.now();
  } catch {
    return Date.now();
  }
}

const items = ref([]);
const vistasHasta = ref(leerVistas());
let temporizador = null;

async function consultar(token) {
  const respuesta = await pedir('trips', 'GET', '/notificaciones', { token }).catch(() => null);
  if (respuesta) items.value = respuesta.items;
}

function iniciar(token) {
  clearInterval(temporizador);
  consultar(token);
  temporizador = setInterval(() => consultar(token), REFRESCO_MS);
}

function detener() {
  clearInterval(temporizador);
  temporizador = null;
  items.value = [];
}

function marcarVistas() {
  vistasHasta.value = Date.now();
  try {
    sessionStorage.setItem(CLAVE, String(vistasHasta.value));
  } catch {
    // Sin almacenamiento solo se pierde el recuerdo de lo ya visto.
  }
}

export function useNotificaciones() {
  return { items, nuevas: computed(() => contarNuevas(items.value, vistasHasta.value)), iniciar, detener, marcarVistas };
}
