import { setTimeout as dormirHasta } from 'node:timers/promises';

// Al abortarse la señal la espera termina enseguida en vez de lanzar, así los ciclos salen limpios.
export const dormir = (milisegundos, senal) => dormirHasta(milisegundos, undefined, { signal: senal }).catch(() => {});

// Cada ciclo arranca en un instante al azar dentro del primer intervalo para que los choferes no pidan todos a la vez.
export async function repetir({ cadaMs, accion, senal, azar = Math.random }) {
  await dormir(azar() * cadaMs, senal);
  while (!senal.aborted) {
    const inicio = performance.now();
    await accion();
    await dormir(Math.max(0, cadaMs - (performance.now() - inicio)), senal);
  }
}
