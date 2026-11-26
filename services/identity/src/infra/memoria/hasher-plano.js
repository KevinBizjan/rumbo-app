const PREFIJO = 'plano:';

export function crearHasherPlano() {
  return {
    hashFicticio: `${PREFIJO}contraseña que nadie conoce`,
    async hashear(password) {
      return `${PREFIJO}${password}`;
    },
    async verificar(hash, password) {
      return hash === `${PREFIJO}${password}`;
    },
  };
}
