const VIGENCIA_MS = 24 * 60 * 60 * 1000;

export function crearStoreIdempotenciaMemoria({ ahora = () => new Date() } = {}) {
  const registros = new Map();
  const llave = (usuarioId, clave) => `${usuarioId}\n${clave}`;

  return {
    // Sin await entre leer y escribir: el event loop no puede intercalar otra reserva.
    async reservar(usuarioId, clave, huella) {
      const existente = registros.get(llave(usuarioId, clave));
      if (existente) {
        const { huella: huellaGuardada, estado, codigoHttp, cuerpo } = existente;
        return { reservada: false, registro: { huella: huellaGuardada, estado, codigoHttp, cuerpo: structuredClone(cuerpo) } };
      }
      registros.set(llave(usuarioId, clave), { huella, estado: 'en_proceso', codigoHttp: null, cuerpo: null, creadoEn: ahora() });
      return { reservada: true };
    },

    async completar(usuarioId, clave, { codigoHttp, cuerpo }) {
      const registro = registros.get(llave(usuarioId, clave));
      if (registro) Object.assign(registro, { estado: 'completada', codigoHttp, cuerpo: structuredClone(cuerpo) });
    },

    async liberar(usuarioId, clave) {
      if (registros.get(llave(usuarioId, clave))?.estado === 'en_proceso') registros.delete(llave(usuarioId, clave));
    },

    async purgarVencidas() {
      const limite = ahora().getTime() - VIGENCIA_MS;
      let borradas = 0;
      for (const [clave, registro] of registros) {
        if (registro.creadoEn.getTime() < limite) {
          registros.delete(clave);
          borradas += 1;
        }
      }
      return borradas;
    },
  };
}
