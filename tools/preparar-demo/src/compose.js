export const SERVICIOS_ESPERADOS = ['postgres', 'redis', 'identity', 'trips', 'location', 'web'];

export function interpretarEstado(salida) {
  const filas = leerFilas(salida);
  const porServicio = new Map(filas.map((fila) => [fila.Service, fila]));
  return SERVICIOS_ESPERADOS.map((servicio) => {
    const fila = porServicio.get(servicio);
    if (!fila) return { servicio, sano: false, estado: 'no existe' };
    return { servicio, sano: fila.Health === 'healthy', estado: fila.Health ? `${fila.State} (${fila.Health})` : fila.State };
  });
}

export function comprobarCompose(estados) {
  const enfermos = estados.filter((estado) => !estado.sano);
  if (enfermos.length === 0) return { nombre: `Servicios de Docker (${estados.length} de ${estados.length} sanos)`, estado: 'ok' };
  return {
    nombre: 'Servicios de Docker',
    estado: 'falla',
    detalle: enfermos.map(({ servicio, estado }) => `${servicio}: ${estado}`),
  };
}

function leerFilas(salida) {
  const texto = salida.trim();
  if (texto === '') return [];
  if (texto.startsWith('[')) return JSON.parse(texto);
  return texto.split('\n').filter((linea) => linea.trim() !== '').map((linea) => JSON.parse(linea));
}
