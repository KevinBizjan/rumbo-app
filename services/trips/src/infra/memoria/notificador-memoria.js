export function crearNotificadorMemoria() {
  const avisos = [];

  return {
    avisos,

    async notificar(aviso) {
      avisos.push({ ...aviso });
    },
  };
}
