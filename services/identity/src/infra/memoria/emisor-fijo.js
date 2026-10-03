export function crearEmisorFijo({ expiraEn }) {
  return {
    async emitir({ id, rol }) {
      return { token: `token-de-${rol}-${id}`, expiraEn };
    },
  };
}
