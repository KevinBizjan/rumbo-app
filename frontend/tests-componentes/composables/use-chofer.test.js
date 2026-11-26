import { ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChofer } from '../../src/composables/use-chofer.js';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { avanzar } from '../apoyo/asincronia.js';
import { CENTRO, cobroDePrueba, perfilDeChofer, viajeDePrueba, viajeFinalizadoDePrueba } from '../apoyo/datos.js';
import { montarComposable, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const CADA_DOS_SEGUNDOS = 2000;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const POSICION = { lat: -27.4, lng: -58.9 };
const SIN_PERFIL = new ErrorApi({ estado: 404, codigo: 'NO_ENCONTRADO', mensaje: 'Todavía no cargaste tu perfil' });

let servidor;

function montarChofer() {
  const { resultado, envoltorio } = montarComposable(() => useChofer(ref(TOKEN_DE_PRUEBA)));
  return { chofer: resultado, envoltorio };
}

async function iniciarConPosicion(punto = POSICION) {
  const montado = montarChofer();
  montado.chofer.fijarPosicionInicial(punto);
  await montado.chofer.iniciarSesion();
  return montado;
}

const ubicaciones = () => llamadasA(pedir, 'POST', '/ubicaciones');

describe('use-chofer', () => {
  beforeEach(() => {
    servidor = {
      perfil: perfilDeChofer({ disponible: false }),
      ofertas: [],
      viajes: [],
    };
    simularRutas(pedir, {
      'GET /choferes/yo': () => servidor.perfil,
      'GET /choferes/yo/ofertas': () => ({ items: servidor.ofertas }),
      'GET /viajes': () => ({ items: servidor.viajes }),
      'POST /ubicaciones': {},
      'PUT /choferes/yo/perfil': ({ opciones }) => ({ ...servidor.perfil, ...opciones.cuerpo }),
      'PUT /choferes/yo/disponibilidad': ({ opciones }) => ({ ...servidor.perfil, disponible: opciones.cuerpo.disponible }),
      'POST /viajes/:id/aceptar': {},
      'POST /viajes/:id/en-camino': {},
      'POST /viajes/:id/iniciar': {},
      'POST /viajes/:id/cancelar': {},
      'POST /viajes/:id/finalizar': () => viajeFinalizadoDePrueba(),
    });
  });

  describe('perfil', () => {
    it('un perfil inexistente (404) muestra el formulario y no es un error', async () => {
      servidor.perfil = SIN_PERFIL;
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      expect(chofer.perfil.value).toBeNull();
      expect(chofer.cargado.value).toBe(true);
      expect(chofer.sinPerfil.value).toBe(true);
      expect(chofer.error.value).toBe('');
    });

    it('con perfil no muestra el formulario y expone si está habilitado y disponible', async () => {
      servidor.perfil = perfilDeChofer({ habilitado: true, disponible: true });
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      expect(chofer.sinPerfil.value).toBe(false);
      expect(chofer.habilitado.value).toBe(true);
      expect(chofer.disponible.value).toBe(true);
    });

    it('antes de cargar no cuenta como "sin perfil"', () => {
      const { chofer } = montarChofer();
      expect(chofer.cargado.value).toBe(false);
      expect(chofer.sinPerfil.value).toBe(false);
    });

    it('un error del servidor que no es 404 se informa con su mensaje', async () => {
      servidor.perfil = new ErrorApi({ estado: 500, codigo: 'ERROR_INTERNO', mensaje: 'Error interno', idCorrelacion: 'abcdef1234567890' });
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      expect(chofer.error.value).toBe('Algo falló de nuestro lado. Probá de nuevo en un momento. (referencia abcdef12)');
    });

    it('guardar el perfil lo envía y deja de pedir el formulario', async () => {
      servidor.perfil = SIN_PERFIL;
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      await chofer.guardarPerfil({ nombre: 'Marcos', patente: 'AB123CD', modelo: 'Fiat Cronos' });

      expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/choferes/yo/perfil', {
        token: TOKEN_DE_PRUEBA, cuerpo: { nombre: 'Marcos', patente: 'AB123CD', modelo: 'Fiat Cronos' },
      });
      expect(chofer.perfil.value.nombre).toBe('Marcos');
      expect(chofer.sinPerfil.value).toBe(false);
    });
  });

  describe('envío de la ubicación', () => {
    it('sin posición no envía nada, aunque esté disponible', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();
      await avanzar(CADA_DOS_SEGUNDOS * 3);

      expect(ubicaciones()).toHaveLength(0);
    });

    it('con posición pero desconectado y sin viaje no envía nada', async () => {
      await iniciarConPosicion();
      await avanzar(CADA_DOS_SEGUNDOS * 3);

      expect(ubicaciones()).toHaveLength(0);
    });

    it('disponible envía su posición cada 2 segundos al servicio location', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      await iniciarConPosicion();
      await avanzar(CADA_DOS_SEGUNDOS * 3);

      expect(ubicaciones()).toHaveLength(3);
      expect(pedir).toHaveBeenCalledWith('location', 'POST', '/ubicaciones', { token: TOKEN_DE_PRUEBA, cuerpo: POSICION });
    });

    it('registra cuándo se envió por última vez la posición, y antes de enviar no hay nada', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      const { chofer } = await iniciarConPosicion();
      expect(chofer.ultimoEnvio.value).toBeNull();

      await avanzar(CADA_DOS_SEGUNDOS);

      expect(chofer.ultimoEnvio.value).toBe(Date.now());
    });

    it('si el envío falla no marca un último envío', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      simularRutas(pedir, {
        'GET /choferes/yo': () => servidor.perfil,
        'GET /choferes/yo/ofertas': { items: [] },
        'GET /viajes': { items: [] },
        'POST /ubicaciones': new ErrorApi({ estado: 429, codigo: 'LIMITE_EXCEDIDO', mensaje: 'Demasiados pedidos' }),
      });
      const { chofer } = await iniciarConPosicion();

      await avanzar(CADA_DOS_SEGUNDOS * 2);

      expect(ubicaciones().length).toBeGreaterThan(0);
      expect(chofer.ultimoEnvio.value).toBeNull();
    });

    it('con un viaje en marcha envía aunque no esté disponible y se acerca 15 % al origen en cada envío', async () => {
      servidor.viajes = [viajeDePrueba({ estado: 'asignado', origen: { lat: -27.5, lng: -59.0 } })];
      const { chofer } = await iniciarConPosicion();
      await avanzar(CADA_DOS_SEGUNDOS);

      expect(ubicaciones()).toHaveLength(1);
      expect(chofer.posicion.value.lat).toBeCloseTo(-27.415, 6);
      expect(chofer.posicion.value.lng).toBeCloseTo(-58.915, 6);
    });

    it('con el viaje en curso se acerca al destino y no al origen', async () => {
      servidor.viajes = [viajeDePrueba({ estado: 'en_curso', origen: { lat: -27.5, lng: -59.0 }, destino: { lat: -27.2, lng: -58.7 } })];
      const { chofer } = await iniciarConPosicion();
      await avanzar(CADA_DOS_SEGUNDOS);

      expect(chofer.posicion.value.lat).toBeCloseTo(-27.37, 6);
      expect(chofer.posicion.value.lng).toBeCloseTo(-58.87, 6);
    });

    it('un viaje programado o terminado no cuenta como viaje en marcha', async () => {
      servidor.viajes = [
        viajeDePrueba({ id: 'a', estado: 'programado' }),
        viajeDePrueba({ id: 'b', estado: 'finalizado' }),
        viajeDePrueba({ id: 'c', estado: 'cancelado_pasajero' }),
      ];
      const { chofer } = await iniciarConPosicion();
      await avanzar(CADA_DOS_SEGUNDOS * 2);

      expect(chofer.viaje.value).toBeNull();
      expect(ubicaciones()).toHaveLength(0);
    });

    it('al ponerse disponible envía la posición enseguida, sin esperar al próximo ciclo', async () => {
      const { chofer } = await iniciarConPosicion();
      await chofer.cambiarDisponibilidad(true);

      expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/choferes/yo/disponibilidad', { token: TOKEN_DE_PRUEBA, cuerpo: { disponible: true } });
      expect(chofer.disponible.value).toBe(true);
      expect(ubicaciones()).toHaveLength(1);
    });

    it('al desconectarse no envía la posición', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      const { chofer } = await iniciarConPosicion();
      await chofer.cambiarDisponibilidad(false);

      expect(chofer.disponible.value).toBe(false);
      expect(ubicaciones()).toHaveLength(0);
    });

    it('si el servidor rechaza la disponibilidad muestra su mensaje y conserva el estado', async () => {
      simularRutas(pedir, {
        'GET /choferes/yo': () => servidor.perfil,
        'GET /choferes/yo/ofertas': { items: [] },
        'GET /viajes': { items: [] },
        'PUT /choferes/yo/disponibilidad': new ErrorApi({ estado: 403, codigo: 'CHOFER_NO_HABILITADO', mensaje: 'Todavía no estás habilitado' }),
      });
      const { chofer } = await iniciarConPosicion();
      await chofer.cambiarDisponibilidad(true);

      expect(chofer.error.value).toBe('Todavía no estás habilitado.');
      expect(chofer.disponible.value).toBe(false);
    });

    it('elegir una posición en el mapa la guarda y la envía enseguida', async () => {
      const { chofer } = montarChofer();
      await chofer.elegirPosicion({ lat: CENTRO.lat, lng: CENTRO.lng, otro: 1 });

      expect(chofer.posicion.value).toEqual(CENTRO);
      expect(ubicaciones()).toHaveLength(1);
    });

    it('la posición inicial solo se fija si todavía no hay una', () => {
      const { chofer } = montarChofer();
      chofer.fijarPosicionInicial(POSICION);
      chofer.fijarPosicionInicial(CENTRO);

      expect(chofer.posicion.value).toEqual(POSICION);
    });
  });

  describe('ofertas y viaje en curso', () => {
    it('refresca ofertas y viaje cada 2 segundos', async () => {
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();
      expect(chofer.ofertas.value).toEqual([]);

      servidor.ofertas = [{ viajeId: 'v1', precioEstimadoCent: 85000, venceEn: '2030-01-01T10:00:20.000Z' }];
      await avanzar(CADA_DOS_SEGUNDOS);
      expect(chofer.ofertas.value).toHaveLength(1);

      servidor.viajes = [viajeDePrueba({ estado: 'en_curso' })];
      await avanzar(CADA_DOS_SEGUNDOS);
      expect(chofer.viaje.value.estado).toBe('en_curso');
    });

    it('el viaje en marcha es el primero de la lista en un estado activo', async () => {
      servidor.viajes = [
        viajeDePrueba({ id: 'a', estado: 'finalizado' }),
        viajeDePrueba({ id: 'b', estado: 'chofer_en_camino' }),
        viajeDePrueba({ id: 'c', estado: 'en_curso' }),
      ];
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      expect(chofer.viaje.value.id).toBe('b');
    });

    it('si un refresco falla conserva lo último que sabía', async () => {
      servidor.viajes = [viajeDePrueba({ estado: 'asignado' })];
      servidor.ofertas = [{ viajeId: 'v1', precioEstimadoCent: 1, venceEn: '2030-01-01T10:00:20.000Z' }];
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();

      simularRutas(pedir, {
        'GET /viajes': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }),
        'GET /choferes/yo/ofertas': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }),
      });
      await avanzar(CADA_DOS_SEGUNDOS);

      expect(chofer.viaje.value.estado).toBe('asignado');
      expect(chofer.ofertas.value).toHaveLength(1);
    });

    it('al desmontar la pantalla deja de refrescar y de enviar', async () => {
      servidor.perfil = perfilDeChofer({ disponible: true });
      const { envoltorio } = await iniciarConPosicion();
      envoltorio.unmount();
      pedir.mockClear();

      await avanzar(CADA_DOS_SEGUNDOS * 5);
      expect(pedir).not.toHaveBeenCalled();
    });

    it('aceptar una oferta manda una clave de idempotencia y vuelve a consultar', async () => {
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();
      pedir.mockClear();
      await chofer.aceptar('v1');

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/v1/aceptar')[0];
      expect(opciones.token).toBe(TOKEN_DE_PRUEBA);
      expect(opciones.clave).toMatch(UUID_V4);
      expect(llamadasA(pedir, 'GET', '/viajes')).toHaveLength(1);
    });

    it('si otro chofer ya tomó el viaje muestra un mensaje en español y no el código', async () => {
      simularRutas(pedir, {
        'GET /choferes/yo': () => servidor.perfil,
        'POST /viajes/v1/aceptar': new ErrorApi({ estado: 409, codigo: 'CHOFER_OCUPADO', mensaje: 'Chofer con viaje activo' }),
      });
      const { chofer } = montarChofer();
      await chofer.aceptar('v1');

      expect(chofer.error.value).toBe('El chofer ya tiene otro viaje activo.');
    });
  });

  describe('avanzar el viaje', () => {
    async function conViaje(estado) {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado })];
      const montado = montarChofer();
      await montado.chofer.iniciarSesion();
      return montado.chofer;
    }

    it('"en camino" e "iniciar" no mandan clave de idempotencia (repetirlos no tiene efecto)', async () => {
      const chofer = await conViaje('asignado');
      await chofer.marcarEnCamino();
      await chofer.iniciar();

      expect(llamadasA(pedir, 'POST', '/viajes/v1/en-camino')[0][3].clave).toBeUndefined();
      expect(llamadasA(pedir, 'POST', '/viajes/v1/iniciar')[0][3].clave).toBeUndefined();
    });

    it('finalizar manda clave de idempotencia y guarda el viaje con su cobro para el comprobante', async () => {
      const chofer = await conViaje('en_curso');
      await chofer.finalizar();

      expect(llamadasA(pedir, 'POST', '/viajes/v1/finalizar')[0][3].clave).toMatch(UUID_V4);
      expect(chofer.comprobante.value.estado).toBe('finalizado');
      expect(chofer.comprobante.value.cobro).toEqual(cobroDePrueba());
    });

    it('al aceptar otro viaje se descarta el comprobante anterior', async () => {
      const chofer = await conViaje('en_curso');
      await chofer.finalizar();
      expect(chofer.comprobante.value).not.toBeNull();

      await chofer.aceptar('v2');

      expect(chofer.comprobante.value).toBeNull();
    });

    it('si finalizar falla no anuncia que el viaje terminó', async () => {
      simularRutas(pedir, {
        'GET /choferes/yo': () => servidor.perfil,
        'GET /choferes/yo/ofertas': { items: [] },
        'GET /viajes': { items: [viajeDePrueba({ id: 'v1', estado: 'en_curso' })] },
        'POST /viajes/v1/finalizar': new ErrorApi({ estado: 409, codigo: 'TRANSICION_INVALIDA', mensaje: 'Transición inválida' }),
      });
      const { chofer } = montarChofer();
      await chofer.iniciarSesion();
      await chofer.finalizar();

      expect(chofer.comprobante.value).toBeNull();
      expect(chofer.error.value).toBe('Ese viaje ya no se puede modificar.');
    });

    it('cancelar manda el motivo sin espacios sobrantes y una clave de idempotencia', async () => {
      const chofer = await conViaje('chofer_en_camino');
      await chofer.cancelar('  pinchó una goma ');

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/v1/cancelar')[0];
      expect(opciones.cuerpo).toEqual({ motivo: 'pinchó una goma' });
      expect(opciones.clave).toMatch(UUID_V4);
    });
  });
});
