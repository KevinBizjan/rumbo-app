export function contarNuevas(items, vistasHastaMs) {
  return items.filter((nota) => new Date(nota.creadoEn).getTime() > vistasHastaMs).length;
}
