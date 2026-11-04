import { ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useViajePasajero } from '../../src/composables/use-viaje-pasajero.js';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { seguirViaje } from '../../src/lib/sse.js';
import { promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { CENTRO, estimacionDePrueba, viajeDePrueba } from '../apoyo/datos.js';
import { montarComposable, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));
vi.mock('../../src/lib/sse.js', async (importarOriginal) => ({ ...(await importarOriginal()), seguirViaje: vi.fn() }));

const PUNTOS = { origen: { ...CENTRO }, destino: { lat: CENTRO.lat + 0.01, lng: CENTRO.lng } };
const programado = (id) => viajeDePrueba({ id, estado: 'programado', programadoPara: '2030-06-01T13:30:00.000Z' });
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let seguidores;

function montarViaje() {
  const { resultado, envoltorio } = montarComposable(() => useViajePasajero(ref(TOKEN_DE_PRUEBA)));
  return { pasajero: resultado, envoltorio };
}

const viajesDelServidor = (items) => ({ 'GET /viajes': { items } });

describe('use-viaje-pasajero', () => {
  beforeEach(() => {
    seguidores = [];
    seguirViaje.mockImplementation((opciones) => {
      const seguidor = { detener: vi.fn(), opciones };
      seguidores.push(seguidor);
      return seguidor;
    });
  });

  describe('qué viaje ocupa la pantalla', () => {
    it('un viaje programado no ocupa la pantalla del viaje actual ni se sigue', async () => {
      simularRutas(pedir, viajesDelServidor([programado('p1')]));
      const { pasajero } = montarViaje();
      await pasajero.cargarActivo();

      expect(pasajero.viaje.value).toBeNull();
      expect(pasajero.activo.value).toBe(false);
      expect(seguirViaje).not.toHaveBeenCalled();
    });

    it('con un programado y uno en marcha sigue al que está en marcha', async () => {
      simularRutas(pedir, viajesDelServidor([programado('p1'), viajeDePrueba({ id: 's1', estado: 'chofer_en_camino' })]));
      const { pasajero } = montarViaje();
      await pasajero.cargarActivo();

      expect(pasajero.viaje.value.id).toBe('s1');
      expect(pasajero.activo.value).toBe(true);
      expect(seguirViaje).toHaveBeenCalledTimes(1);
      expect(seguirViaje.mock.calls[0][0]).toMatchObject({ viajeId: 's1', token: TOKEN_DE_PRUEBA });
    });

    it('los viajes terminados tampoco ocupan la pantalla', async () => {
      simularRutas(pedir, viajesDelServidor([
        viajeDePrueba({ id: 'a', estado: 'finalizado' }),
        viajeDePrueba({ id: 'b', estado: 'cancelado_pasajero' }),
        viajeDePrueba({ id: 'c', estado: 'sin_choferes_disponibles' }),
      ]));
      const { pasajero } = montarViaje();
      await pasajero.cargarActivo();

      expect(pasajero.viaje.value).toBeNull();
      expect(seguirViaje).not.toHaveBeenCalled();
    });

    it('si no puede listar los viajes no rompe y deja la pantalla libre', async () => {
      simularRutas(pedir, { 'GET /viajes': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }) });
      const { pasajero } = montarViaje();
      await pasajero.cargarActivo();

      expect(pasajero.viaje.value).toBeNull();
      expect(pasajero.error.value).toBe('');
    });
  });

  describe('al terminar el viaje seguido', () => {
    async function pedirYTerminar(viajesAlTerminar) {
      simularRutas(pedir, {
        'POST /viajes': viajeDePrueba({ id: 'v1' }),
        'GET /viajes/v1': viajeDePrueba({ id: 'v1', estado: 'finalizado', precioFinalCent: 90000 }),
        ...viajesDelServidor(viajesAlTerminar),
      });
      const montado = montarViaje();
      await montado.pasajero.pedirViaje(PUNTOS);
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'finalizado' });
      return montado;
    }

    it('pasa al viaje activo si hay uno y deja de seguir el anterior', async () => {
      const { pasajero } = await pedirYTerminar([
        viajeDePrueba({ id: 'v1', estado: 'finalizado' }),
        viajeDePrueba({ id: 'v2', estado: 'asignado' }),
      ]);

      expect(pasajero.viaje.value.id).toBe('v2');
      expect(seguidores).toHaveLength(2);
      expect(seguidores[0].detener).toHaveBeenCalled();
      expect(seguidores[1].opciones.viajeId).toBe('v2');
    });

    it('si no hay otro activo se queda mostrando el viaje terminado', async () => {
      const { pasajero } = await pedirYTerminar([viajeDePrueba({ id: 'v1', estado: 'finalizado' })]);

      expect(pasajero.viaje.value.id).toBe('v1');
      expect(pasajero.viaje.value.estado).toBe('finalizado');
      expect(pasajero.activo.value).toBe(false);
      expect(seguidores).toHaveLength(1);
    });

    it('un viaje programado pendiente no reemplaza al viaje terminado', async () => {
      const { pasajero } = await pedirYTerminar([viajeDePrueba({ id: 'v1', estado: 'finalizado' }), programado('p1')]);

      expect(pasajero.viaje.value.id).toBe('v1');
      expect(seguidores).toHaveLength(1);
    });
  });

  describe('seguimiento en vivo', () => {
    async function viajeSeguido(extra = {}) {
      simularRutas(pedir, {
        'POST /viajes': viajeDePrueba({ id: 'v1' }),
        'GET /viajes/v1': viajeDePrueba({ id: 'v1', estado: 'asignado' }),
        'GET /viajes/v1/seguimiento': { chofer: { id: 'c1', nombre: 'Marcos', posicion: { lat: -27.46, lng: -58.99 } } },
        ...extra,
      });
      const montado = montarViaje();
      await montado.pasajero.pedirViaje(PUNTOS);
      return montado.pasajero;
    }

    it('no repite en la línea de tiempo un estado igual al anterior', async () => {
      const pasajero = await viajeSeguido();
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'solicitado' });
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'solicitado' });
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'asignado' });

      expect(pasajero.linea.value.map((paso) => paso.estado)).toEqual(['solicitado', 'asignado']);
    });

    it('al asignarse carga al chofer y su posición, y las posiciones nuevas se suman a la estela', async () => {
      const pasajero = await viajeSeguido();
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'asignado' });

      expect(pasajero.chofer.value.nombre).toBe('Marcos');
      expect(pasajero.posicionDelChofer.value).toEqual({ lat: -27.46, lng: -58.99 });

      seguidores[0].opciones.alPosicion({ lat: -27.455, lng: -58.985, ignorado: true });
      expect(pasajero.estela.value).toEqual([{ lat: -27.46, lng: -58.99 }, { lat: -27.455, lng: -58.985 }]);
      expect(pasajero.posicionDelChofer.value).toEqual({ lat: -27.455, lng: -58.985 });
    });

    it('la posición inicial del seguimiento no pisa una estela que ya empezó', async () => {
      const pasajero = await viajeSeguido();
      seguidores[0].opciones.alPosicion({ lat: -27.4, lng: -58.9 });
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'asignado' });

      expect(pasajero.estela.value).toEqual([{ lat: -27.4, lng: -58.9 }]);
    });

    it('guarda el estado de la conexión que informa el seguidor', async () => {
      const pasajero = await viajeSeguido();
      seguidores[0].opciones.alConexion('reconectando');
      expect(pasajero.conexion.value).toBe('reconectando');
    });
  });

  describe('estimación', () => {
    function estimacionesEnVuelo() {
      const primera = promesaPendiente();
      const segunda = promesaPendiente();
      const cola = [primera.promesa, segunda.promesa];
      simularRutas(pedir, { 'POST /viajes/estimacion': () => cola.shift() });
      const { pasajero } = montarViaje();
      const enVuelo = [pasajero.estimar(PUNTOS), pasajero.estimar(PUNTOS)];
      return { pasajero, primera, segunda, enVuelo };
    }

    it('una estimación vieja que llega después no pisa a la nueva', async () => {
      const { pasajero, primera, segunda, enVuelo } = estimacionesEnVuelo();

      segunda.resolver(estimacionDePrueba({ precioEstimadoCent: 200 }));
      primera.resolver(estimacionDePrueba({ precioEstimadoCent: 100 }));
      await Promise.all(enVuelo);

      expect(pasajero.estimacion.value.precioEstimadoCent).toBe(200);
      expect(pasajero.estimando.value).toBe(false);
    });

    it('una estimación vieja que llega antes se descarta y se sigue esperando la nueva', async () => {
      const { pasajero, primera, segunda, enVuelo } = estimacionesEnVuelo();

      primera.resolver(estimacionDePrueba({ precioEstimadoCent: 100 }));
      await vaciarPromesas();
      expect(pasajero.estimacion.value).toBeNull();
      expect(pasajero.estimando.value).toBe(true);

      segunda.resolver(estimacionDePrueba({ precioEstimadoCent: 200 }));
      await Promise.all(enVuelo);
      expect(pasajero.estimacion.value.precioEstimadoCent).toBe(200);
      expect(pasajero.estimando.value).toBe(false);
    });

    it('el error de una estimación vieja no pisa a la nueva', async () => {
      const { pasajero, primera, segunda, enVuelo } = estimacionesEnVuelo();

      segunda.resolver(estimacionDePrueba({ precioEstimadoCent: 200 }));
      primera.rechazar(new ErrorApi({ estado: 422, codigo: 'VIAJE_EXCEDE_MAXIMO', mensaje: 'Demasiado lejos' }));
      await Promise.all(enVuelo);

      expect(pasajero.estimacion.value.precioEstimadoCent).toBe(200);
      expect(pasajero.errorDeEstimacion.value).toBe('');
    });

    it('el error de la estimación actual borra la anterior y muestra el texto amable, no el código', async () => {
      simularRutas(pedir, {
        'POST /viajes/estimacion': new ErrorApi({ estado: 422, codigo: 'VIAJE_EXCEDE_MAXIMO', mensaje: 'La distancia supera el máximo' }),
      });
      const { pasajero } = montarViaje();
      pasajero.estimacion.value = estimacionDePrueba();
      await pasajero.estimar(PUNTOS);

      expect(pasajero.estimacion.value).toBeNull();
      expect(pasajero.errorDeEstimacion.value).toBe('Ese destino queda demasiado lejos. Elegí uno más cercano.');
      expect(pasajero.estimando.value).toBe(false);
    });

    it('limpiar la estimación invalida la que está en vuelo', async () => {
      const pendiente = promesaPendiente();
      simularRutas(pedir, { 'POST /viajes/estimacion': () => pendiente.promesa });
      const { pasajero } = montarViaje();
      const enVuelo = pasajero.estimar(PUNTOS);

      pasajero.limpiarEstimacion();
      pendiente.resolver(estimacionDePrueba());
      await enVuelo;

      expect(pasajero.estimacion.value).toBeNull();
      expect(pasajero.estimando.value).toBe(false);
    });
  });

  describe('pedir, agendar y cancelar', () => {
    it('pedir un viaje manda una clave de idempotencia, empieza a seguirlo y descarta la estimación', async () => {
      simularRutas(pedir, { 'POST /viajes': viajeDePrueba({ id: 'v1' }) });
      const { pasajero } = montarViaje();
      pasajero.estimacion.value = estimacionDePrueba();

      await pasajero.pedirViaje(PUNTOS);

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes')[0];
      expect(opciones).toMatchObject({ token: TOKEN_DE_PRUEBA, cuerpo: PUNTOS });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(pasajero.viaje.value.id).toBe('v1');
      expect(pasajero.estimacion.value).toBeNull();
      expect(seguirViaje).toHaveBeenCalledTimes(1);
    });

    it('si el servidor rechaza el pedido muestra el texto amable y no sigue nada', async () => {
      simularRutas(pedir, {
        'POST /viajes': new ErrorApi({ estado: 422, codigo: 'FUERA_DE_ZONA', mensaje: 'Origen fuera de zona' }),
      });
      const { pasajero } = montarViaje();
      await pasajero.pedirViaje(PUNTOS);

      expect(pasajero.error.value).toBe('El origen está fuera de la zona de servicio.');
      expect(pasajero.viaje.value).toBeNull();
      expect(pasajero.cargando.value).toBe(false);
      expect(seguirViaje).not.toHaveBeenCalled();
    });

    it('agendar manda la fecha junto al trayecto y no pone al viaje en pantalla', async () => {
      simularRutas(pedir, { 'POST /viajes/programados': programado('p1') });
      const { pasajero } = montarViaje();
      const creado = await pasajero.agendarViaje(PUNTOS, '2030-06-01T13:30:00.000Z');

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/programados')[0];
      expect(opciones.cuerpo).toEqual({ ...PUNTOS, programadoPara: '2030-06-01T13:30:00.000Z' });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(creado.id).toBe('p1');
      expect(pasajero.viaje.value).toBeNull();
      expect(seguirViaje).not.toHaveBeenCalled();
    });

    it.each([
      ['', {}],
      ['   ', {}],
      ['  me equivoqué de dirección ', { motivo: 'me equivoqué de dirección' }],
    ])('cancelar con el motivo "%s" manda el cuerpo %j', async (motivo, cuerpo) => {
      simularRutas(pedir, { 'POST /viajes': viajeDePrueba({ id: 'v1' }), 'POST /viajes/v1/cancelar': {} });
      const { pasajero } = montarViaje();
      await pasajero.pedirViaje(PUNTOS);
      await pasajero.cancelar(motivo);

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/v1/cancelar')[0];
      expect(opciones.cuerpo).toEqual(cuerpo);
      expect(opciones.clave).toMatch(UUID_V4);
    });

    it('descartar deja de seguir el viaje y limpia la pantalla', async () => {
      simularRutas(pedir, { 'POST /viajes': viajeDePrueba({ id: 'v1' }) });
      const { pasajero } = montarViaje();
      await pasajero.pedirViaje(PUNTOS);
      pasajero.descartar();

      expect(seguidores[0].detener).toHaveBeenCalled();
      expect(pasajero.viaje.value).toBeNull();
      expect(pasajero.chofer.value).toBeNull();
      expect(pasajero.linea.value).toEqual([]);
    });

    it('al desmontar la pantalla deja de seguir el viaje', async () => {
      simularRutas(pedir, { 'POST /viajes': viajeDePrueba({ id: 'v1' }) });
      const { pasajero, envoltorio } = montarViaje();
      await pasajero.pedirViaje(PUNTOS);
      envoltorio.unmount();

      expect(seguidores[0].detener).toHaveBeenCalled();
    });
  });
});
