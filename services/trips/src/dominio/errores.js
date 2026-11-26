export class ErrorDeDominio extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorDeDominio';
    this.codigo = codigo;
    this.esDeDominio = true;
  }
}

export class DatosInvalidos extends ErrorDeDominio {
  constructor(mensaje) {
    super('VALIDACION_FALLIDA', mensaje);
  }
}

export class NoEncontrado extends ErrorDeDominio {
  constructor() {
    super('NO_ENCONTRADO', 'Recurso no encontrado');
  }
}

export class ChoferNoHabilitado extends ErrorDeDominio {
  constructor() {
    super('CHOFER_NO_HABILITADO', 'El chofer no está habilitado');
  }
}

export class ChoferOcupado extends ErrorDeDominio {
  constructor() {
    super('CHOFER_OCUPADO', 'El chofer tiene un viaje activo o una ventana solapada');
  }
}

export class OfertaInvalida extends ErrorDeDominio {
  constructor() {
    super('OFERTA_INVALIDA', 'No tenés una oferta pendiente y vigente para ese viaje');
  }
}

export class ViajeNoDisponible extends ErrorDeDominio {
  constructor() {
    super('VIAJE_NO_DISPONIBLE', 'El viaje ya no está disponible');
  }
}

export class TransicionInvalida extends ErrorDeDominio {
  constructor(desde, hacia) {
    super('TRANSICION_INVALIDA', `El viaje en estado ${desde} no puede pasar a ${hacia}`);
  }
}

export class OrigenIgualDestino extends ErrorDeDominio {
  constructor() {
    super('ORIGEN_IGUAL_DESTINO', 'El origen y el destino son el mismo punto');
  }
}

export class FueraDeZona extends ErrorDeDominio {
  constructor() {
    super('FUERA_DE_ZONA', 'El origen está fuera de las zonas de operación');
  }
}

export class ViajeExcedeMaximo extends ErrorDeDominio {
  constructor() {
    super('VIAJE_EXCEDE_MAXIMO', 'El viaje supera la distancia máxima permitida');
  }
}

export class ServicioNoDisponible extends ErrorDeDominio {
  constructor(mensaje = 'El servicio no está disponible; probá de nuevo más tarde') {
    super('SERVICIO_NO_DISPONIBLE', mensaje);
  }
}

export class ProgramacionInvalida extends ErrorDeDominio {
  constructor(mensaje) {
    super('PROGRAMACION_INVALIDA', mensaje);
  }
}

// Comparte el código con las demás transiciones rechazadas: el estado es válido pero todavía no es la hora.
export class AunNoEsHora extends ErrorDeDominio {
  constructor(mensaje) {
    super('TRANSICION_INVALIDA', mensaje);
  }
}
