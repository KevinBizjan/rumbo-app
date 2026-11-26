import { OfertaInvalida } from './errores.js';

export class Oferta {
  constructor(datos) {
    Object.assign(this, datos);
  }

  estaVigente(ahora) {
    return this.estado === 'pendiente' && this.venceEn > ahora;
  }

  aceptar(ahora) {
    if (!this.estaVigente(ahora)) throw new OfertaInvalida();
    this.estado = 'aceptada';
    this.respondidaEn = ahora;
  }

  vencer() {
    this.estado = 'vencida';
  }

  promover(venceEn) {
    this.estado = 'pendiente';
    this.venceEn = venceEn;
  }
}
