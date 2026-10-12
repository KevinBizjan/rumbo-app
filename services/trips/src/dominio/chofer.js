import { ChoferNoHabilitado, DatosInvalidos } from './errores.js';

export class Chofer {
  constructor(datos) {
    Object.assign(this, datos);
  }

  declararDisponibilidad(disponible) {
    if (disponible && !this.habilitado) throw new ChoferNoHabilitado();
    this.disponible = disponible;
  }
}

export function validarPerfil({ nombre, patente, modelo }) {
  for (const [campo, valor] of Object.entries({ nombre, patente, modelo })) {
    if (typeof valor !== 'string' || valor.trim() === '') throw new DatosInvalidos(`${campo} es obligatorio`);
  }
}
