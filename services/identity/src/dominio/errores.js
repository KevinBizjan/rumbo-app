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

export class EmailYaRegistrado extends ErrorDeDominio {
  constructor() {
    super('EMAIL_YA_REGISTRADO', 'El email ya está registrado');
  }
}

export class CredencialesInvalidas extends ErrorDeDominio {
  constructor() {
    super('NO_AUTENTICADO', 'Email o contraseña incorrectos');
  }
}

export class NoEncontrado extends ErrorDeDominio {
  constructor() {
    super('NO_ENCONTRADO', 'Recurso no encontrado');
  }
}
