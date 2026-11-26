import { obtenerContexto } from './contexto.js';

export function crearClienteInterno({ urlBase, claveInterna, timeoutMs }) {
  return async function pedir(ruta, { metodo = 'GET', cuerpo } = {}) {
    const { idPedido } = obtenerContexto();
    const encabezados = { 'X-Internal-Key': claveInterna };
    if (idPedido) encabezados['X-Request-Id'] = idPedido;
    if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';

    const respuesta = await fetch(new URL(ruta, urlBase), {
      method: metodo,
      headers: encabezados,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const esJson = respuesta.headers.get('content-type')?.includes('application/json');
    return { estado: respuesta.status, cuerpo: esJson ? await respuesta.json() : null };
  };
}
