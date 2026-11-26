export function crearRutaFija({ distanciaM = 1800, duracionS = 216 } = {}) {
  return {
    async calcular() {
      return { distanciaM, duracionS };
    },
  };
}
