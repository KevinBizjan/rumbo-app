import { METROS_POR_GRADO, aRadianes, compararPorDistancia, distanciaEnMetros } from './distancia.js';
import { estaVigente } from './ubicacion.js';

// Las celdas son cuadradas en grados: cerca de los polos se angostan y la búsqueda deja de ser confiable.
const LATITUD_MAXIMA = 80;

export function crearGrilla({ celdaM, ttlS }) {
  const celdaGrados = celdaM / METROS_POR_GRADO;
  const celdas = new Map();
  const posiciones = new Map();

  function actualizar(choferId, lat, lng, registradoEn) {
    const previa = posiciones.get(choferId);
    if (previa && registradoEn < previa.registradoEn) return;
    const clave = claveDe(Math.floor(lat / celdaGrados), Math.floor(lng / celdaGrados));
    if (previa?.clave !== clave) {
      if (previa) quitarDeCelda(previa.clave, choferId);
      agregarACelda(clave, choferId);
    }
    posiciones.set(choferId, { lat, lng, registradoEn, clave });
  }

  function posicionDe(choferId) {
    const posicion = posiciones.get(choferId);
    return posicion ? { lat: posicion.lat, lng: posicion.lng, registradoEn: posicion.registradoEn } : null;
  }

  function buscarCercanos(lat, lng, radioM, limite, ahora) {
    const origen = { lat, lng };
    const anchoM = anchoMinimoDeCeldaM(lat, radioM);
    const anillos = Math.ceil(radioM / anchoM);
    const encontrados = [];
    const recoger = (clave) => recogerDeCelda(clave, { origen, radioM, ahora }, encontrados);

    // Con pocos choferes es más barato mirar las celdas ocupadas que las del radio.
    if ((2 * anillos + 1) ** 2 > celdas.size) {
      for (const clave of celdas.keys()) recoger(clave);
      return encontrados.sort(compararPorDistancia).slice(0, limite);
    }

    const centro = { fila: Math.floor(lat / celdaGrados), columna: Math.floor(lng / celdaGrados) };
    for (let k = 0; k <= anillos; k++) {
      for (const clave of clavesDelAnillo(centro, k)) recoger(clave);
      if (encontrados.length < limite) continue;
      encontrados.sort(compararPorDistancia);
      // Lo que queda sin explorar está a más de k celdas: si el último elegido ya está más cerca, no puede aparecer uno mejor.
      if (encontrados[limite - 1].distanciaM <= k * anchoM) break;
    }
    return encontrados.sort(compararPorDistancia).slice(0, limite);
  }

  function recogerDeCelda(clave, { origen, radioM, ahora }, encontrados) {
    for (const choferId of celdas.get(clave) ?? []) {
      const posicion = posiciones.get(choferId);
      if (!estaVigente(posicion.registradoEn, ahora, ttlS)) continue;
      const distanciaM = distanciaEnMetros(origen, posicion);
      if (distanciaM <= radioM) encontrados.push({ choferId, distanciaM, lat: posicion.lat, lng: posicion.lng });
    }
  }

  function quitarDeCelda(clave, choferId) {
    const choferes = celdas.get(clave);
    choferes.delete(choferId);
    if (choferes.size === 0) celdas.delete(clave);
  }

  function agregarACelda(clave, choferId) {
    if (!celdas.has(clave)) celdas.set(clave, new Set());
    celdas.get(clave).add(choferId);
  }

  // En longitud la celda mide menos metros cuanto más alta la latitud; se usa la más alta que toca el radio.
  function anchoMinimoDeCeldaM(lat, radioM) {
    const latitudMasAlta = Math.min(Math.abs(lat) + radioM / METROS_POR_GRADO, LATITUD_MAXIMA);
    return celdaM * Math.cos(aRadianes(latitudMasAlta));
  }

  return { actualizar, buscarCercanos, posicionDe };
}

function claveDe(fila, columna) {
  return `${fila}:${columna}`;
}

function* clavesDelAnillo({ fila, columna }, k) {
  if (k === 0) {
    yield claveDe(fila, columna);
    return;
  }
  for (let d = -k; d <= k; d++) {
    yield claveDe(fila - k, columna + d);
    yield claveDe(fila + k, columna + d);
  }
  for (let d = -k + 1; d <= k - 1; d++) {
    yield claveDe(fila + d, columna - k);
    yield claveDe(fila + d, columna + k);
  }
}
