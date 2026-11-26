const ETIQUETAS = { base: 'Base (sin carga)', ingenuo: 'Ingenua', optimizado: 'Final' };

// Arma las filas de las dos tablas de docs/mediciones.md para copiarlas sin retipear los números.
export function filasDeTabla(fila) {
  const etiqueta = fila.escenario === 'base' ? ETIQUETAS.base : `${ETIQUETAS[fila.escenario]}, ${fila.choferes} choferes`;
  const { solicitud, health, asignacion, lagEventLoopMs, rssMb } = fila;
  const segundos = (milisegundos) => (typeof milisegundos === 'number' ? (milisegundos / 1000).toFixed(2) : '—');

  const solicitudes = [
    etiqueta, fila.corrida, solicitud.latenciaMs.p50, solicitud.latenciaMs.p95, solicitud.latenciaMs.p99,
    segundos(asignacion?.p50), segundos(asignacion?.p95), fila.pedidosPorSegundo,
  ];
  const livianos = [
    etiqueta, fila.corrida, health.latenciaMs.p50, health.latenciaMs.p95, health.latenciaMs.p99,
    lagEventLoopMs.location.p99, lagEventLoopMs.location.max, lagEventLoopMs.trips.p99, lagEventLoopMs.trips.max,
    rssMb.location, rssMb.trips,
  ];
  return { solicitudes: comoFila(solicitudes), livianos: comoFila(livianos) };
}

function comoFila(celdas) {
  return `| ${celdas.join(' | ')} |`;
}
