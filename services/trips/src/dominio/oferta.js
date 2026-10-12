export class Oferta {
  constructor(datos) {
    Object.assign(this, datos);
  }

  estaVigente(ahora) {
    return this.estado === 'pendiente' && this.venceEn > ahora;
  }
}
