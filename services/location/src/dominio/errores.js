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
