// Percentil por rango más cercano: el valor más chico que deja al menos p % de las muestras a su izquierda.
export function percentil(ordenados, p) {
  if (ordenados.length === 0) return null;
  const posicion = Math.ceil((p / 100) * ordenados.length) - 1;
  return ordenados[Math.max(0, posicion)];
}

export function resumir(muestras) {
  const ordenados = [...muestras].sort((a, b) => a - b);
  return {
    cantidad: ordenados.length,
    p50: redondear(percentil(ordenados, 50)),
    p95: redondear(percentil(ordenados, 95)),
    p99: redondear(percentil(ordenados, 99)),
    max: redondear(ordenados.at(-1) ?? null),
  };
}

function redondear(valor) {
  return valor === null ? null : Math.round(valor * 100) / 100;
}
