const TIMEOUT_MS = 3000;

export async function comprobarSalud({ nombre, url, rutas = ['/health', '/ready'], pedir = fetch }) {
  const problemas = [];
  for (const ruta of rutas) {
    try {
      const respuesta = await pedir(`${url}${ruta}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (respuesta.status !== 200) problemas.push(`${ruta} respondió ${respuesta.status}`);
    } catch (error) {
      problemas.push(`${ruta} no responde (${error.cause?.code ?? error.name})`);
    }
  }
  const etiqueta = `${nombre} responde ${rutas.join(' y ')}`;
  return problemas.length === 0 ? { nombre: etiqueta, estado: 'ok' } : { nombre: etiqueta, estado: 'falla', detalle: problemas };
}
