export function crearRelojManual(inicio) {
  let actual = new Date(inicio);

  return {
    ahora: () => new Date(actual),

    avanzar(milisegundos) {
      actual = new Date(actual.getTime() + milisegundos);
    },
  };
}
