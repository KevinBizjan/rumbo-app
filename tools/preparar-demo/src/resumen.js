const ETIQUETAS = { ok: '[ok]   ', aviso: '[aviso]', falla: '[falla]' };

export function lineasDe(resultado) {
  const encabezado = `${ETIQUETAS[resultado.estado]} ${resultado.nombre}`;
  return [encabezado, ...(resultado.detalle ?? []).map((linea) => `        ${linea}`)];
}

export function resumir(resultados) {
  const fallas = resultados.filter((resultado) => resultado.estado === 'falla').length;
  const avisos = resultados.filter((resultado) => resultado.estado === 'aviso').length;
  return {
    lineas: resultados.flatMap(lineasDe),
    fallas,
    avisos,
    final: textoFinal(fallas, avisos),
  };
}

function textoFinal(fallas, avisos) {
  if (fallas > 0) return `No está listo: ${fallas} ${fallas === 1 ? 'comprobación falló' : 'comprobaciones fallaron'}.`;
  if (avisos > 0) return `Listo para presentar, con ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}.`;
  return 'Listo para presentar.';
}
