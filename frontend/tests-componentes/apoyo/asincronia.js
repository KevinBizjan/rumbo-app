import { vi } from 'vitest';

// Con relojes falsos no sirve flushPromises (espera un timer real): se avanza 0 ms, que deja correr todas las promesas pendientes.
export const vaciarPromesas = () => vi.advanceTimersByTimeAsync(0);

export const avanzar = (milisegundos) => vi.advanceTimersByTimeAsync(milisegundos);

export function promesaPendiente() {
  let resolver;
  let rechazar;
  const promesa = new Promise((alResolver, alRechazar) => {
    resolver = alResolver;
    rechazar = alRechazar;
  });
  return { promesa, resolver, rechazar };
}
