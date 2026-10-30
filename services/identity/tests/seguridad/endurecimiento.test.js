import { after, before, describe, test } from 'node:test';
import { comprobacionesDeEndurecimiento } from '@rumbo/shared/verificaciones-http.js';
import { levantarIdentity } from '../ayudas.js';

let identity;

before(async () => {
  identity = await levantarIdentity();
});

after(() => identity.cerrar());

describe('endurecimiento HTTP de identity', () => {
  for (const { nombre, ejecutar } of comprobacionesDeEndurecimiento) {
    test(nombre, () => ejecutar({
      url: identity.url,
      origenPermitido: identity.config.origenesCors[0],
      rutaConCuerpo: '/auth/login',
      claveInterna: identity.config.claveInterna,
    }));
  }
});
