import { ProgramacionInvalida } from './errores.js';

const MS_POR_MINUTO = 60_000;
export const MAXIMA_ANTICIPACION_DIAS = 30;

export function validarProgramacion({ programadoPara, ahora, minAnticipacionMin }) {
  if (!(programadoPara instanceof Date) || Number.isNaN(programadoPara.getTime())) {
    throw new ProgramacionInvalida('La fecha del viaje no es válida');
  }
  const desde = ahora.getTime() + minAnticipacionMin * MS_POR_MINUTO;
  const hasta = ahora.getTime() + MAXIMA_ANTICIPACION_DIAS * 24 * 60 * MS_POR_MINUTO;
  if (programadoPara.getTime() < desde) {
    throw new ProgramacionInvalida(`El viaje se tiene que agendar con al menos ${minAnticipacionMin} minutos de anticipación`);
  }
  if (programadoPara.getTime() > hasta) {
    throw new ProgramacionInvalida(`El viaje no puede agendarse con más de ${MAXIMA_ANTICIPACION_DIAS} días de anticipación`);
  }
}
