const COLUMNAS = ['Escalón (pedidos/s objetivo)', 'Pedidos/s logrados', 'p95 (ms)', 'Errores (%)', '429'];

// k6 v2 pasa a un formato nuevo del resumen: las estadísticas pueden venir en `values` o directo en la métrica.
const estadistica = (metrica, clave) => metrica?.values?.[clave] ?? metrica?.[clave] ?? 0;

export function filasPorEscalon(metricas, escalones) {
  return escalones.flatMap(({ tasa }) => {
    const escalon = `{escalon:${tasa}}`;
    const pedidos = estadistica(metricas[`http_reqs${escalon}`], 'count');
    if (pedidos === 0) return [];
    const avanceS = Math.max(estadistica(metricas[`avance_escalon${escalon}`], 'max'), 1);
    return [{
      objetivo: tasa,
      logrado: pedidos / avanceS,
      p95Ms: estadistica(metricas[`http_req_duration${escalon}`], 'p(95)'),
      erroresPct: estadistica(metricas[`errores${escalon}`], 'rate') * 100,
      limitadas: estadistica(metricas[`limitadas${escalon}`], 'count'),
    }];
  });
}

export function tablaMarkdown(filas) {
  const encabezado = [`| ${COLUMNAS.join(' | ')} |`, `|${COLUMNAS.map(() => '---').join('|')}|`];
  const cuerpo = filas.map((fila) => `| ${fila.objetivo} | ${fila.logrado.toFixed(1)} | ${Math.round(fila.p95Ms)} | ${fila.erroresPct.toFixed(2)} | ${fila.limitadas} |`);
  return [...encabezado, ...cuerpo].join('\n');
}

export function umbralesFallidos(metricas) {
  return Object.entries(metricas).flatMap(([nombre, metrica]) => {
    const umbrales = metrica.thresholds ?? {};
    const lista = Array.isArray(umbrales) ? umbrales.map((umbral) => [umbral.source, umbral]) : Object.entries(umbrales);
    return lista.filter(([, umbral]) => umbral.ok === false).map(([expresion]) => `${nombre}: ${expresion}`);
  });
}

export function lineasDeCarrera(metricas) {
  const validas = estadistica(metricas.carrera_valida, 'passes');
  const total = validas + estadistica(metricas.carrera_valida, 'fails');
  return [
    `Carreras: ${total}, con un solo ganador y el viaje asignado a él: ${validas}`,
    `Duración de las aceptaciones simultáneas (p95): ${Math.round(estadistica(metricas.carrera_duracion, 'p(95)'))} ms`,
  ];
}

function textoDelResumen({ titulo, filas, extra, fallidos }) {
  const tabla = filas.length > 0 ? `${tablaMarkdown(filas)}\n\n` : '';
  const detalle = extra.length > 0 ? `${extra.join('\n')}\n\n` : '';
  const veredicto = fallidos.length > 0 ? `Umbrales que no se cumplieron:\n${fallidos.map((fallido) => `- ${fallido}`).join('\n')}` : 'Todos los umbrales se cumplieron.';
  return `${titulo}\n\n${tabla}${detalle}${veredicto}\n`;
}

// Devuelve lo que handleSummary escribe: la consola y, en k6/resultados/, la tabla en Markdown y los datos completos.
export function armarResumen(datos, { escenario, perfil, destino, escalones = [], extra = [] }) {
  const metricas = datos.metrics;
  const titulo = `${escenario} - perfil ${perfil} - destino ${destino}`;
  const texto = textoDelResumen({ titulo, filas: filasPorEscalon(metricas, escalones), extra, fallidos: umbralesFallidos(metricas) });
  const base = `k6/resultados/${escenario}-${perfil}-${destino}`;
  return {
    stdout: `\n${texto}`,
    [`${base}.md`]: `# ${texto}`,
    [`${base}.json`]: JSON.stringify({ ...datos, setup_data: undefined }, null, 2),
  };
}
