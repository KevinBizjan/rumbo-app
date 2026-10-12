const MS_POR_MINUTO = 60_000;

export function calcularVentana({ inicio, duracionEstS, margenMin }) {
  const margenMs = margenMin * MS_POR_MINUTO;
  return {
    inicio: new Date(inicio.getTime() - margenMs),
    fin: new Date(inicio.getTime() + duracionEstS * 1000 + margenMs),
  };
}

// Intervalos [inicio, fin): dos ventanas contiguas no se solapan, igual que el tstzrange de la base.
export function seSolapan(a, b) {
  return a.inicio < b.fin && b.inicio < a.fin;
}
