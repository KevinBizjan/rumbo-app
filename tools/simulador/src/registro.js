import { resumir } from './percentiles.js';

// Acumula latencias por nombre y contadores; al final entrega el resumen que se imprime.
export function crearRegistro() {
  const latencias = new Map();
  const contadores = new Map();

  return {
    medir(nombre, milisegundos) {
      if (!latencias.has(nombre)) latencias.set(nombre, []);
      latencias.get(nombre).push(milisegundos);
    },

    contar(nombre) {
      contadores.set(nombre, (contadores.get(nombre) ?? 0) + 1);
    },

    resumen() {
      return {
        latenciasMs: Object.fromEntries([...latencias].map(([nombre, muestras]) => [nombre, resumir(muestras)])),
        contadores: Object.fromEntries(contadores),
      };
    },
  };
}
