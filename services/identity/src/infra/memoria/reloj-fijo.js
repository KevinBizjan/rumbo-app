export function crearRelojFijo(fecha) {
  return {
    ahora: () => new Date(fecha),
  };
}
