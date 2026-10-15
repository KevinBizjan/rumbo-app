const MS_POR_DIA = 86_400_000;

export function crearPoliticaRetencion({ minIntervaloS, retencionDias }) {
  const ultimoAdmitido = new Map();

  return {
    // Síncrono a propósito: sin await entre leer y fijar el último instante, dos pedidos del mismo chofer no se pisan.
    admiteEnHistorial(choferId, instante) {
      const ultimo = ultimoAdmitido.get(choferId);
      if (ultimo !== undefined) {
        const transcurridoMs = instante.getTime() - ultimo;
        // Un reloj que retrocede (transcurrido negativo) admite el punto y lo toma como nuevo punto de partida.
        if (transcurridoMs >= 0 && transcurridoMs < minIntervaloS * 1000) return false;
      }
      ultimoAdmitido.set(choferId, instante.getTime());
      return true;
    },

    corteDePurga(ahora) {
      return new Date(ahora.getTime() - retencionDias * MS_POR_DIA);
    },
  };
}
