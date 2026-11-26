import { afterEach, beforeEach, describe, test } from 'node:test';
import { comprobacionesDeEndurecimiento } from '@rumbo/shared/verificaciones-http.js';
import { levantarLocation, MODOS } from '../ayudas.js';

for (const modo of MODOS) {
  describe(`endurecimiento HTTP de location, modo ${modo}`, () => {
    let location;

    beforeEach(async () => {
      location = await levantarLocation({ variables: { UBICACIONES_MODO: modo } });
    });

    afterEach(() => location.cerrar());

    for (const { nombre, ejecutar } of comprobacionesDeEndurecimiento) {
      test(nombre, () => ejecutar({
        url: location.url,
        origenPermitido: location.config.origenesCors[0],
        rutaConCuerpo: '/ubicaciones',
        claveInterna: location.config.claveInterna,
      }));
    }
  });
}
