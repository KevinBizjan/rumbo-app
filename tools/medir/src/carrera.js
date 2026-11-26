// Resume cuántas aceptaciones exitosas hubo en cada viaje: con el bloqueo tiene que ser 1 en todos.
export function resumirExitosas(exitosasPorViaje) {
  return {
    viajes: exitosasPorViaje.length,
    minimo: Math.min(...exitosasPorViaje),
    maximo: Math.max(...exitosasPorViaje),
    viajesConMasDeUna: exitosasPorViaje.filter((exitosas) => exitosas > 1).length,
  };
}

const ETIQUETAS = { off: 'Sin bloqueo (`off`)', on: 'Con bloqueo (`on`)' };

// Arma la fila de la tabla de docs/mediciones.md sección 2 para copiarla sin retipear los números.
export function filaDeCarrera(fila) {
  const { exitosas, aceptar, lagEventLoopMs, rssMb } = fila;
  const celdas = [
    ETIQUETAS[fila.bloqueo], fila.corrida, `${exitosas.viajesConMasDeUna} de ${exitosas.viajes}`, `${exitosas.minimo} / ${exitosas.maximo}`,
    aceptar.latenciaMs.p50, aceptar.latenciaMs.p95, aceptar.latenciaMs.p99, fila.pedidosPorSegundo,
    lagEventLoopMs.p99, lagEventLoopMs.max, rssMb,
  ];
  return `| ${celdas.join(' | ')} |`;
}
