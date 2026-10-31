import { nextTick, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChoferesCercanos } from '../../src/composables/use-choferes-cercanos.js';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { avanzar, promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { montarComposable, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const REFRESCO_MS = 6000;
const ESPERA_TRAS_MOVER_MS = 300;
const ORIGEN = { lat: -27.45, lng: -58.98 };
const OTRO_ORIGEN = { lat: -27.46, lng: -58.99 };
const respuesta = (items, radioM = 2000) => ({ radioM, items });

let origen;
let activa;

function montarCercanos() {
  const { resultado, envoltorio } = montarComposable(() => useChoferesCercanos({ token: ref(TOKEN_DE_PRUEBA), origen, activa }));
  return { cercanos: resultado, envoltorio };
}

async function cambiarOrigen(nuevo) {
  origen.value = nuevo;
  await vaciarPromesas();
}

describe('use-choferes-cercanos', () => {
  beforeEach(() => {
    origen = ref({ ...ORIGEN });
    activa = ref(true);
    pedir.mockResolvedValue(respuesta([{ lat: -27.451, lng: -58.981 }]));
  });

  it('consulta con las coordenadas del origen a seis decimales y guarda los autos y el radio', async () => {
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await vaciarPromesas();

    expect(pedir).toHaveBeenCalledWith('trips', 'GET', '/choferes/cercanos?lat=-27.450000&lng=-58.980000', { token: TOKEN_DE_PRUEBA });
    expect(cercanos.autos.value).toEqual([{ lat: -27.451, lng: -58.981 }]);
    expect(cercanos.radioM.value).toBe(2000);
    expect(cercanos.cargado.value).toBe(true);
  });

  it('no consulta si no hay origen', async () => {
    origen.value = null;
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await avanzar(REFRESCO_MS * 2);
    expect(pedir).not.toHaveBeenCalled();
  });

  it('no consulta mientras no esté activa', async () => {
    activa.value = false;
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await avanzar(REFRESCO_MS * 2);
    expect(pedir).not.toHaveBeenCalled();
  });

  it('vuelve a consultar cada 6 segundos', async () => {
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await avanzar(REFRESCO_MS - 1);
    expect(pedir).toHaveBeenCalledTimes(1);
    await avanzar(1);
    expect(pedir).toHaveBeenCalledTimes(2);
    await avanzar(REFRESCO_MS);
    expect(pedir).toHaveBeenCalledTimes(3);
  });

  it('al mover el origen espera 300 ms y consulta una sola vez aunque lo muevan varias veces', async () => {
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await vaciarPromesas();
    pedir.mockClear();

    await cambiarOrigen({ lat: -27.451, lng: -58.981 });
    await avanzar(100);
    await cambiarOrigen({ lat: -27.452, lng: -58.982 });
    await avanzar(100);
    await cambiarOrigen({ ...OTRO_ORIGEN });
    await avanzar(ESPERA_TRAS_MOVER_MS - 1);
    expect(pedir).not.toHaveBeenCalled();

    await avanzar(1);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir).toHaveBeenCalledWith('trips', 'GET', '/choferes/cercanos?lat=-27.460000&lng=-58.990000', { token: TOKEN_DE_PRUEBA });
  });

  it('al mover el origen marca los datos como no cargados hasta que llega la nueva respuesta', async () => {
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await vaciarPromesas();
    expect(cercanos.cargado.value).toBe(true);

    await cambiarOrigen({ ...OTRO_ORIGEN });
    expect(cercanos.cargado.value).toBe(false);

    await avanzar(ESPERA_TRAS_MOVER_MS);
    expect(cercanos.cargado.value).toBe(true);
  });

  describe('respuestas fuera de orden', () => {
    async function dosConsultasEnVuelo() {
      const primera = promesaPendiente();
      const segunda = promesaPendiente();
      pedir.mockReset();
      pedir.mockReturnValueOnce(primera.promesa).mockReturnValueOnce(segunda.promesa);
      const { cercanos } = montarCercanos();
      cercanos.iniciar();
      await vaciarPromesas();
      await cambiarOrigen({ ...OTRO_ORIGEN });
      await avanzar(ESPERA_TRAS_MOVER_MS);
      expect(pedir).toHaveBeenCalledTimes(2);
      return { cercanos, primera, segunda };
    }

    it('una respuesta tardía de una consulta anterior no pisa a la más nueva', async () => {
      const { cercanos, primera, segunda } = await dosConsultasEnVuelo();

      segunda.resolver(respuesta([{ lat: 2, lng: 2 }], 1500));
      await vaciarPromesas();
      primera.resolver(respuesta([{ lat: 1, lng: 1 }], 3000));
      await vaciarPromesas();

      expect(cercanos.autos.value).toEqual([{ lat: 2, lng: 2 }]);
      expect(cercanos.radioM.value).toBe(1500);
    });

    it('si la anterior llega primero se descarta y se espera a la más nueva', async () => {
      const { cercanos, primera, segunda } = await dosConsultasEnVuelo();

      primera.resolver(respuesta([{ lat: 1, lng: 1 }]));
      await vaciarPromesas();
      expect(cercanos.autos.value).toEqual([]);
      expect(cercanos.cargado.value).toBe(false);

      segunda.resolver(respuesta([{ lat: 2, lng: 2 }]));
      await vaciarPromesas();
      expect(cercanos.autos.value).toEqual([{ lat: 2, lng: 2 }]);
    });
  });

  it('si la consulta falla conserva los autos anteriores y sigue intentando', async () => {
    const { cercanos } = montarCercanos();
    cercanos.iniciar();
    await vaciarPromesas();

    pedir.mockRejectedValue(new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }));
    await avanzar(REFRESCO_MS);
    expect(cercanos.autos.value).toEqual([{ lat: -27.451, lng: -58.981 }]);

    pedir.mockResolvedValue(respuesta([]));
    await avanzar(REFRESCO_MS);
    expect(cercanos.autos.value).toEqual([]);
  });

  describe('cuando ya hay un viaje (la pantalla deja de estar activa)', () => {
    it('vacía los autos y deja de consultar', async () => {
      const { cercanos } = montarCercanos();
      cercanos.iniciar();
      await vaciarPromesas();
      expect(cercanos.autos.value).toHaveLength(1);

      activa.value = false;
      await nextTick();
      expect(cercanos.autos.value).toEqual([]);

      pedir.mockClear();
      await avanzar(REFRESCO_MS * 5);
      expect(pedir).not.toHaveBeenCalled();
    });

    it('cancela la espera pendiente de un origen recién movido', async () => {
      const { cercanos } = montarCercanos();
      cercanos.iniciar();
      await vaciarPromesas();
      pedir.mockClear();

      await cambiarOrigen({ ...OTRO_ORIGEN });
      activa.value = false;
      await avanzar(ESPERA_TRAS_MOVER_MS * 2);
      expect(pedir).not.toHaveBeenCalled();
    });

    it('al volver a estar activa consulta enseguida y retoma el intervalo', async () => {
      const { cercanos } = montarCercanos();
      cercanos.iniciar();
      await vaciarPromesas();
      activa.value = false;
      await nextTick();
      pedir.mockClear();

      activa.value = true;
      await vaciarPromesas();
      expect(pedir).toHaveBeenCalledTimes(1);
      await avanzar(REFRESCO_MS);
      expect(pedir).toHaveBeenCalledTimes(2);
    });
  });

  it('al desmontar la pantalla deja de consultar', async () => {
    const { cercanos, envoltorio } = montarCercanos();
    cercanos.iniciar();
    await vaciarPromesas();
    pedir.mockClear();

    envoltorio.unmount();
    await avanzar(REFRESCO_MS * 3);
    expect(pedir).not.toHaveBeenCalled();
  });
});
