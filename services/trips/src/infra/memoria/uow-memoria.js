import { crearRepositorioChoferesMemoria } from './repositorio-choferes-memoria.js';
import { crearRepositorioOfertasMemoria } from './repositorio-ofertas-memoria.js';
import { crearRepositorioViajesMemoria } from './repositorio-viajes-memoria.js';

export function crearUowMemoria(tablas) {
  let turno = Promise.resolve();

  return {
    // Una transacción a la vez: la segunda arranca cuando la primera confirmó o se deshizo.
    ejecutar(trabajo) {
      const ejecucion = turno.then(() => transaccion(tablas, trabajo));
      turno = ejecucion.catch(() => {});
      return ejecucion;
    },
  };
}

// Se trabaja sobre una copia y recién al final se vuelca sobre las tablas: si el trabajo lanza, se descarta.
async function transaccion(tablas, trabajo) {
  const copia = structuredClone(tablas);
  const resultado = await trabajo({
    viajes: crearRepositorioViajesMemoria(copia),
    choferes: crearRepositorioChoferesMemoria(copia),
    ofertas: crearRepositorioOfertasMemoria(copia),
  });
  for (const [nombre, tabla] of Object.entries(copia)) {
    tablas[nombre].clear();
    for (const [clave, fila] of tabla) tablas[nombre].set(clave, fila);
  }
  return resultado;
}
