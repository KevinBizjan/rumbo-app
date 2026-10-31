export const ARCHIVOS_TAREA_PESADA = [
  { archivo: 'tarea-pesada-base.json', etiqueta: 'Base', clase: 'fill-neutral' },
  { archivo: 'tarea-pesada-ingenua.json', etiqueta: 'Ingenua', clase: 'fill-error' },
  { archivo: 'tarea-pesada-final.json', etiqueta: 'Final', clase: 'fill-success' },
];

export const ARCHIVOS_CARRERA = [
  { archivo: 'carrera-sin-bloqueo.json', etiqueta: 'Sin bloqueo', clase: 'fill-error' },
  { archivo: 'carrera-con-bloqueo.json', etiqueta: 'Con bloqueo', clase: 'fill-success' },
];

export const METRICAS_TAREA_PESADA = [
  { titulo: 'POST /viajes p95 (ms)', ruta: 'solicitud.latenciaMs.p95', hipotesis: 'Hipótesis: base ~30, ingenua > 100, final < 60' },
  { titulo: '/health p95 (ms)', ruta: 'health.latenciaMs.p95', hipotesis: 'Hipótesis: base ~3, ingenua > 10, final < 6' },
  { titulo: 'Lag del event loop de location, p99 (ms)', ruta: 'lagEventLoopMs.location.p99', hipotesis: 'Hipótesis: base ~20, ingenua > 40, final < 25' },
  { titulo: 'Pedidos por segundo', ruta: 'pedidosPorSegundo', hipotesis: 'Más es mejor; la ingenua incluye pedidos con error' },
];

export const METRICAS_CARRERA = [
  { titulo: 'Viajes con más de una aceptación (de 100)', ruta: 'exitosas.viajesConMasDeUna', hipotesis: 'Hipótesis: sin bloqueo >= 90, con bloqueo 0' },
  { titulo: 'aceptar p95 (ms)', ruta: 'aceptar.latenciaMs.p95', hipotesis: 'Hipótesis: sin bloqueo < 400, con bloqueo < 800' },
];

export function valorEn(objeto, ruta) {
  return ruta.split('.').reduce((actual, clave) => actual?.[clave], objeto);
}

export function armarGrupos(conjuntos, ruta) {
  return conjuntos.map(({ etiqueta, clase, corridas }) => ({
    etiqueta,
    clase,
    valores: corridas.map((corrida) => valorEn(corrida, ruta)),
  }));
}
