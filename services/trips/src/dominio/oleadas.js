import { randomUUID } from 'node:crypto';
import { Oferta } from './oferta.js';

export function crearOleadas({ viajeId, choferIds, oleadaTamano, ofertaTtlS, ahora }) {
  return choferIds.map((choferId, indice) => {
    const oleada = Math.floor(indice / oleadaTamano) + 1;
    const enCurso = oleada === 1;
    return new Oferta({
      id: randomUUID(),
      viajeId,
      choferId,
      orden: indice + 1,
      oleada,
      estado: enCurso ? 'pendiente' : 'en_espera',
      venceEn: enCurso ? vencimiento(ahora, ofertaTtlS) : null,
      creadoEn: ahora,
      respondidaEn: null,
    });
  });
}

export function avanzarOleadas(ofertas, { ahora, ofertaTtlS }) {
  const vencidas = ofertas.filter((oferta) => oferta.estado === 'pendiente' && oferta.venceEn <= ahora);
  for (const oferta of vencidas) oferta.vencer();
  if (ofertas.some((oferta) => oferta.estado === 'pendiente')) return { cambiadas: vencidas, agotadas: false };

  const enEspera = ofertas.filter((oferta) => oferta.estado === 'en_espera');
  if (enEspera.length === 0) return { cambiadas: vencidas, agotadas: true };

  const siguiente = Math.min(...enEspera.map((oferta) => oferta.oleada));
  const promovidas = enEspera.filter((oferta) => oferta.oleada === siguiente);
  for (const oferta of promovidas) oferta.promover(vencimiento(ahora, ofertaTtlS));
  return { cambiadas: [...vencidas, ...promovidas], agotadas: false };
}

function vencimiento(ahora, ofertaTtlS) {
  return new Date(ahora.getTime() + ofertaTtlS * 1000);
}
