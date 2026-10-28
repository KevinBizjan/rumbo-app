import { randomUUID } from 'node:crypto';
import { AunNoEsHora, ChoferNoHabilitado, DatosInvalidos, TransicionInvalida } from './errores.js';
import { calcularVentana } from './ventana.js';

const DESDE = {
  asignado: ['solicitado', 'programado'],
  sin_choferes_disponibles: ['solicitado', 'programado'],
  chofer_en_camino: ['asignado'],
  en_curso: ['chofer_en_camino'],
  finalizado: ['en_curso'],
  cancelado_pasajero: ['programado', 'solicitado', 'asignado', 'chofer_en_camino'],
  cancelado_chofer: ['asignado', 'chofer_en_camino'],
  cancelado_operador: ['programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso'],
};

const CANCELACION_DE = {
  pasajero: 'cancelado_pasajero',
  chofer: 'cancelado_chofer',
  operador: 'cancelado_operador',
};

export class Viaje {
  constructor(datos) {
    Object.assign(this, datos);
  }

  static solicitar({ pasajeroId, origen, destino, estimacion, ahora }) {
    return new Viaje({
      id: randomUUID(),
      pasajeroId,
      choferId: null,
      estado: 'solicitado',
      origen: { lat: origen.lat, lng: origen.lng },
      destino: { lat: destino.lat, lng: destino.lng },
      distanciaEstM: estimacion.distanciaM,
      duracionEstS: estimacion.duracionS,
      precioEstimadoCent: estimacion.precioEstimadoCent,
      distanciaRealM: null,
      duracionRealS: null,
      precioFinalCent: null,
      baseTarifaFinal: null,
      programadoPara: null,
      busquedaDesde: null,
      busquedaIniciadaEn: null,
      ventana: null,
      canceladoPor: null,
      motivoCancelacion: null,
      creadoEn: ahora,
      asignadoEn: null,
      iniciadoEn: null,
      finalizadoEn: null,
      actualizadoEn: ahora,
      version: 1,
    });
  }

  static agendar({ pasajeroId, origen, destino, estimacion, programadoPara, antelacionMin, ahora }) {
    const viaje = Viaje.solicitar({ pasajeroId, origen, destino, estimacion, ahora });
    return Object.assign(viaje, {
      estado: 'programado',
      programadoPara,
      busquedaDesde: new Date(programadoPara.getTime() - antelacionMin * 60_000),
    });
  }

  esDelPasajero(usuarioId) {
    return this.pasajeroId === usuarioId;
  }

  esDelChofer(usuarioId) {
    return this.choferId !== null && this.choferId === usuarioId;
  }

  estaBuscandoChofer() {
    return this.estado === 'solicitado' || this.estado === 'programado';
  }

  exigirTransicion(hacia) {
    if (!DESDE[hacia].includes(this.estado)) throw new TransicionInvalida(this.estado, hacia);
  }

  asignar({ chofer, margenMin, ahora }) {
    this.exigirTransicion('asignado');
    if (!chofer.habilitado) throw new ChoferNoHabilitado();
    this.#pasarA('asignado', ahora, {
      choferId: chofer.usuarioId,
      ventana: calcularVentana({ inicio: this.programadoPara ?? ahora, duracionEstS: this.duracionEstS, margenMin }),
      asignadoEn: ahora,
    });
  }

  registrarInicioDeBusqueda({ ahora }) {
    if (this.estado !== 'programado' || this.busquedaIniciadaEn !== null) throw new TransicionInvalida(this.estado, 'búsqueda');
    this.busquedaIniciadaEn = ahora;
    this.actualizadoEn = ahora;
  }

  marcarSinChoferes({ ahora }) {
    this.#pasarA('sin_choferes_disponibles', ahora);
  }

  cancelar({ actor, motivo, ahora }) {
    if (!Object.hasOwn(CANCELACION_DE, actor)) throw new DatosInvalidos('Ese actor no puede cancelar un viaje');
    const motivoLimpio = motivo?.trim() || null;
    if (actor !== 'pasajero' && !motivoLimpio) throw new DatosInvalidos('El motivo de la cancelación es obligatorio');
    this.#pasarA(CANCELACION_DE[actor], ahora, { canceladoPor: actor, motivoCancelacion: motivoLimpio });
  }

  // Un viaje programado puede salir recién `inicioAnticipacionMin` minutos antes de la hora pedida.
  marcarEnCamino({ ahora, inicioAnticipacionMin = 0 }) {
    this.exigirTransicion('chofer_en_camino');
    if (this.programadoPara && ahora.getTime() < this.programadoPara.getTime() - inicioAnticipacionMin * 60_000) {
      throw new AunNoEsHora(`El viaje programado puede salir desde ${inicioAnticipacionMin} minutos antes de la hora pedida`);
    }
    this.#pasarA('chofer_en_camino', ahora);
  }

  iniciar({ ahora }) {
    this.#pasarA('en_curso', ahora, { iniciadoEn: ahora });
  }

  finalizar({ distanciaRealM, duracionRealS, precioFinalCent, baseTarifaFinal, ahora }) {
    this.#pasarA('finalizado', ahora, { distanciaRealM, duracionRealS, precioFinalCent, baseTarifaFinal, finalizadoEn: ahora });
  }

  // La transición se valida antes de tocar ningún campo: un rechazo no deja el viaje a medio cambiar.
  #pasarA(hacia, ahora, cambios = {}) {
    this.exigirTransicion(hacia);
    Object.assign(this, cambios, { estado: hacia, actualizadoEn: ahora });
  }
}
