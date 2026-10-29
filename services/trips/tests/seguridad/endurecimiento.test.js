import { after, before, describe, test } from 'node:test';
import { comprobacionesDeEndurecimiento } from '@rumbo/shared/verificaciones-http.js';
import { levantarTrips } from '../ayudas.js';

let trips;

before(async () => {
  trips = await levantarTrips();
});

after(() => trips.cerrar());

describe('endurecimiento HTTP de trips', () => {
  for (const { nombre, ejecutar } of comprobacionesDeEndurecimiento) {
    test(nombre, () => ejecutar({
      url: trips.url,
      origenPermitido: trips.config.origenesCors[0],
      rutaConCuerpo: '/viajes',
      claveInterna: trips.config.claveInterna,
    }));
  }
});
