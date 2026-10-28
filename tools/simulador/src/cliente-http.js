import { randomUUID } from 'node:crypto';

// Mide cuánto tarda cada pedido y lo anota en el registro bajo el nombre de la operación.
export function crearClienteHttp({ registro }) {
  return async function pedir(operacion, { url, metodo = 'GET', token, cuerpo, conClave = false }) {
    const inicio = performance.now();
    try {
      const respuesta = await fetch(url, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(cuerpo && { 'Content-Type': 'application/json' }),
          ...(conClave && { 'Idempotency-Key': randomUUID() }),
        },
        body: cuerpo && JSON.stringify(cuerpo),
      });
      const texto = await respuesta.text();
      registro.medir(operacion, performance.now() - inicio);
      if (respuesta.status >= 400) registro.contar(`${operacion}_${respuesta.status}`);
      return { estado: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
    } catch {
      registro.contar(`${operacion}_sin_respuesta`);
      return { estado: 0, cuerpo: null };
    }
  };
}
