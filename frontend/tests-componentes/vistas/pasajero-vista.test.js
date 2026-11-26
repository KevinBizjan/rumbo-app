import { beforeEach, describe, expect, it, vi } from 'vitest';
import CampoDeUbicacion from '../../src/components/campo-de-ubicacion.vue';
import MapaVivo from '../../src/components/mapa-vivo.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { seguirViaje } from '../../src/lib/sse.js';
import PasajeroVista from '../../src/views/pasajero-vista.vue';
import { avanzar, promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { CENTRO, cobroDePrueba, estimacionDePrueba, FUERA_DE_LA_ZONA, viajeDePrueba, viajeFinalizadoDePrueba, zonaDePrueba } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));
vi.mock('../../src/lib/sse.js', async (importarOriginal) => ({ ...(await importarOriginal()), seguirViaje: vi.fn() }));

const ESPERA_ESTIMACION_MS = 400;
const DESTINO = { lat: CENTRO.lat + 0.01, lng: CENTRO.lng + 0.01 };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let servidor;
let seguidores;

const botonDe = (vista, texto) => vista.findAll('button').find((boton) => boton.text().startsWith(texto));
const botonPedir = (vista) => botonDe(vista, 'Pedir viaje');
const botonAgendar = (vista) => botonDe(vista, 'Agendar viaje');
const elegirEnMapa = (vista, punto) => vista.findComponent(MapaVivo).vm.$emit('elegir', punto);
const estimaciones = () => llamadasA(pedir, 'POST', '/viajes/estimacion');

async function montarVista() {
  const vista = montar(PasajeroVista);
  await vaciarPromesas();
  return vista;
}

async function elegirDestinoYEstimar(vista, destino = DESTINO) {
  elegirEnMapa(vista, destino);
  await vaciarPromesas();
  await avanzar(ESPERA_ESTIMACION_MS);
  await vaciarPromesas();
}

async function activarOrigenYElegir(vista, punto) {
  await vista.findAllComponents(CampoDeUbicacion)[0].get('[role="button"]').trigger('click');
  elegirEnMapa(vista, punto);
  await vaciarPromesas();
}

async function pasarAAgendar(vista) {
  await vista.findAll('[role="tab"]').find((pestana) => pestana.text() === 'Agendar').trigger('click');
}

describe('pasajero-vista', () => {
  beforeEach(() => {
    iniciarSesionDePrueba('pasajero');
    seguidores = [];
    seguirViaje.mockImplementation((opciones) => {
      const seguidor = { detener: vi.fn(), opciones };
      seguidores.push(seguidor);
      return seguidor;
    });
    servidor = {
      zonas: [zonaDePrueba()],
      viajes: [],
      cercanos: [{ lat: CENTRO.lat + 0.001, lng: CENTRO.lng }],
      estimacion: estimacionDePrueba(),
      viajeFinalizado: viajeFinalizadoDePrueba(),
    };
    simularRutas(pedir, {
      'GET /zonas': () => ({ items: servidor.zonas }),
      'GET /viajes': () => ({ items: servidor.viajes }),
      'GET /choferes/cercanos': () => ({ radioM: 2000, items: servidor.cercanos }),
      'POST /viajes/estimacion': () => servidor.estimacion,
      'POST /viajes': viajeDePrueba({ id: 'v1' }),
      'POST /viajes/programados': viajeDePrueba({ id: 'p1', estado: 'programado', programadoPara: '2030-06-01T13:30:00.000Z' }),
      'GET /viajes/:id': () => servidor.viajeFinalizado,
      'POST /viajes/:id/cancelar': {},
    });
  });

  describe('el botón "Pedir viaje"', () => {
    it('empieza deshabilitado: todavía falta elegir el destino y la estimación', async () => {
      const vista = await montarVista();
      expect(botonPedir(vista).text()).toBe('Pedir viaje');
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();
    });

    it('se habilita con estimación, origen dentro de la zona y choferes cerca, y muestra el precio', async () => {
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);

      expect(botonPedir(vista).text()).toBe('Pedir viaje · $ 850,00');
      expect(botonPedir(vista).attributes('disabled')).toBeUndefined();
      expect(vista.text()).toContain('1 chofer disponible cerca');
    });

    it('dice a qué distancia está el chofer más cercano', async () => {
      servidor.cercanos = [
        { lat: CENTRO.lat + 0.01, lng: CENTRO.lng },
        { lat: CENTRO.lat + 0.001, lng: CENTRO.lng },
      ];
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);

      expect(vista.text()).toContain('2 choferes disponibles cerca · el más cercano a 111 m');
    });

    it('queda deshabilitado si no hay choferes cerca, aunque haya estimación', async () => {
      servidor.cercanos = [];
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);

      expect(vista.text()).toContain('$ 850,00');
      expect(vista.text()).toContain('No hay choferes disponibles cerca ahora');
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();
    });

    it('queda deshabilitado si el origen está fuera de la zona, lo avisa y no estima', async () => {
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      expect(estimaciones()).toHaveLength(1);

      await activarOrigenYElegir(vista, FUERA_DE_LA_ZONA);
      await avanzar(ESPERA_ESTIMACION_MS * 2);

      expect(vista.text()).toContain('Ese punto está fuera de la zona de servicio.');
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();
      expect(botonPedir(vista).text()).toBe('Pedir viaje');
      expect(estimaciones()).toHaveLength(1);
      expect(vista.text()).not.toContain('chofer disponible');
    });

    it('queda deshabilitado mientras la estimación está en camino', async () => {
      const pendiente = promesaPendiente();
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /viajes': { items: [] },
        'GET /choferes/cercanos': { radioM: 2000, items: servidor.cercanos },
        'POST /viajes/estimacion': () => pendiente.promesa,
      });
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);

      expect(vista.find('.skeleton').exists()).toBe(true);
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();

      pendiente.resolver(estimacionDePrueba());
      await vaciarPromesas();
      expect(vista.find('.skeleton').exists()).toBe(false);
      expect(botonPedir(vista).attributes('disabled')).toBeUndefined();
    });

    it('queda deshabilitado mientras se envía el pedido, para no pedir dos veces', async () => {
      const pendiente = promesaPendiente();
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      simularRutas(pedir, { 'POST /viajes': () => pendiente.promesa });

      await botonPedir(vista).trigger('click');
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();
      await botonPedir(vista).trigger('click');
      expect(llamadasA(pedir, 'POST', '/viajes')).toHaveLength(1);
    });

    it('al pedir manda el trayecto con una clave de idempotencia y pasa al panel del viaje', async () => {
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      await botonPedir(vista).trigger('click');
      await vaciarPromesas();

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes')[0];
      expect(opciones.token).toBe(TOKEN_DE_PRUEBA);
      expect(opciones.cuerpo).toEqual({ origen: CENTRO, destino: DESTINO });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(vista.text()).toContain('Buscando chofer');
      expect(vista.text()).not.toContain('¿A dónde vamos?');
    });
  });

  describe('errores del servidor', () => {
    it('VIAJE_EXCEDE_MAXIMO al estimar muestra el texto amable y no el código', async () => {
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /viajes': { items: [] },
        'GET /choferes/cercanos': { radioM: 2000, items: servidor.cercanos },
        'POST /viajes/estimacion': new ErrorApi({ estado: 422, codigo: 'VIAJE_EXCEDE_MAXIMO', mensaje: 'La distancia supera el máximo' }),
      });
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);

      expect(vista.get('.alert-warning').text()).toBe('Ese destino queda demasiado lejos. Elegí uno más cercano.');
      expect(vista.text()).not.toContain('VIAJE_EXCEDE_MAXIMO');
      expect(botonPedir(vista).attributes('disabled')).toBeDefined();
    });

    it('VIAJE_EXCEDE_MAXIMO al pedir muestra el texto amable y deja el formulario', async () => {
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      simularRutas(pedir, {
        'POST /viajes': new ErrorApi({ estado: 422, codigo: 'VIAJE_EXCEDE_MAXIMO', mensaje: 'La distancia supera el máximo' }),
      });
      await botonPedir(vista).trigger('click');
      await vaciarPromesas();

      expect(vista.get('.alert-error').text()).toBe('Ese destino queda demasiado lejos. Elegí uno más cercano.');
      expect(vista.text()).not.toContain('VIAJE_EXCEDE_MAXIMO');
      expect(vista.text()).toContain('¿A dónde vamos?');
    });
  });

  describe('modo "Agendar"', () => {
    it('pide fecha y hora y cambia el botón principal', async () => {
      const vista = await montarVista();
      expect(vista.find('input[type="datetime-local"]').exists()).toBe(false);

      await pasarAAgendar(vista);

      expect(vista.find('input[type="datetime-local"]').exists()).toBe(true);
      expect(botonAgendar(vista)).toBeDefined();
      expect(botonPedir(vista)).toBeUndefined();
    });

    it('el botón queda deshabilitado hasta tener estimación y fecha', async () => {
      const vista = await montarVista();
      await pasarAAgendar(vista);
      expect(botonAgendar(vista).attributes('disabled')).toBeDefined();

      await elegirDestinoYEstimar(vista);
      expect(botonAgendar(vista).attributes('disabled')).toBeDefined();

      await botonDe(vista, 'En 3 h').trigger('click');
      expect(botonAgendar(vista).attributes('disabled')).toBeUndefined();
      expect(botonAgendar(vista).text()).toBe('Agendar viaje · $ 850,00');
    });

    it('no exige que haya choferes cerca: se asignan cuando se acerca la hora', async () => {
      servidor.cercanos = [];
      const vista = await montarVista();
      await pasarAAgendar(vista);
      await elegirDestinoYEstimar(vista);
      await botonDe(vista, 'En 3 h').trigger('click');

      expect(botonAgendar(vista).attributes('disabled')).toBeUndefined();
      expect(vista.text()).not.toContain('No hay choferes disponibles cerca');
    });

    it('llama a /viajes/programados con la hora elegida en UTC y no a /viajes', async () => {
      vi.setSystemTime(new Date('2030-06-01T12:00:00.000Z'));
      const vista = await montarVista();
      await pasarAAgendar(vista);
      await elegirDestinoYEstimar(vista);
      await botonDe(vista, 'En 90 min').trigger('click');
      await botonAgendar(vista).trigger('click');
      await vaciarPromesas();

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/programados')[0];
      expect(opciones.token).toBe(TOKEN_DE_PRUEBA);
      expect(opciones.cuerpo).toEqual({ origen: CENTRO, destino: DESTINO, programadoPara: '2030-06-01T13:30:00.000Z' });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(llamadasA(pedir, 'POST', '/viajes')).toHaveLength(0);
    });

    it('al agendar avisa, enlaza a "Mis viajes", limpia el destino y vuelve al modo "Ahora" sin seguir un viaje', async () => {
      const vista = await montarVista();
      await pasarAAgendar(vista);
      await elegirDestinoYEstimar(vista);
      await botonDe(vista, 'En 3 h').trigger('click');
      await botonAgendar(vista).trigger('click');
      await vaciarPromesas();

      expect(vista.get('[role="status"]').text()).toContain('Viaje agendado');
      expect(vista.get('[role="status"] a').attributes('href')).toBe('/mis-viajes');
      expect(vista.find('input[type="datetime-local"]').exists()).toBe(false);
      expect(botonPedir(vista).text()).toBe('Pedir viaje');
      expect(seguirViaje).not.toHaveBeenCalled();
    });
  });

  describe('con un viaje', () => {
    it('si ya hay un viaje en marcha al abrir la pantalla lo muestra en lugar del formulario', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'asignado' })];
      const vista = await montarVista();

      expect(vista.text()).toContain('Chofer asignado');
      expect(vista.text()).toContain('$ 850,00');
      expect(vista.text()).not.toContain('¿A dónde vamos?');
      expect(vista.findComponent(MapaVivo).props('seguir')).toBe(true);
      expect(vista.findComponent(MapaVivo).props('autos')).toEqual([]);
    });

    it('un viaje agendado no reemplaza al formulario', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'p1', estado: 'programado', programadoPara: '2030-06-01T13:30:00.000Z' })];
      const vista = await montarVista();

      expect(vista.text()).toContain('¿A dónde vamos?');
      expect(vista.findComponent(MapaVivo).props('seguir')).toBe(false);
    });

    it('cancelar manda el motivo escrito', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'solicitado' })];
      const vista = await montarVista();
      await vista.get('input[placeholder^="Motivo"]').setValue('Ya no lo necesito');
      await botonDe(vista, 'Cancelar viaje').trigger('click');
      await vaciarPromesas();

      expect(pedir).toHaveBeenCalledWith('trips', 'POST', '/viajes/v1/cancelar', {
        token: TOKEN_DE_PRUEBA, cuerpo: { motivo: 'Ya no lo necesito' }, clave: expect.stringMatching(UUID_V4),
      });
    });

    async function terminarElViaje() {
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      await botonPedir(vista).trigger('click');
      await vaciarPromesas();

      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'finalizado' });
      await vaciarPromesas();
      return vista;
    }

    it('cuando el viaje termina muestra el comprobante con el pago aprobado y deja pedir otro', async () => {
      const vista = await terminarElViaje();
      const comprobante = vista.get('[aria-label="Comprobante del viaje"]');

      expect(comprobante.text()).toContain('Pago aprobado');
      expect(comprobante.text()).toContain('$ 915,00');
      expect(comprobante.text()).toContain('ref-abc123');
      expect(botonDe(vista, 'Cancelar viaje')).toBeUndefined();

      await botonDe(vista, 'Pedir otro viaje').trigger('click');
      expect(vista.text()).toContain('¿A dónde vamos?');
    });

    it('un cobro rechazado se muestra como rechazado, sin decir que el pago se aprobó', async () => {
      servidor.viajeFinalizado = viajeFinalizadoDePrueba({ cobro: cobroDePrueba({ estado: 'rechazado' }) });
      const vista = await terminarElViaje();
      const comprobante = vista.get('[aria-label="Comprobante del viaje"]');

      expect(comprobante.text()).toContain('Pago rechazado');
      expect(comprobante.text()).not.toContain('Pago aprobado');
    });

    it('si el cobro todavía no llegó dice que el viaje se completó y que confirma el pago, sin afirmar que se pagó', async () => {
      servidor.viajeFinalizado = viajeFinalizadoDePrueba({ cobro: undefined });
      const vista = await terminarElViaje();
      const comprobante = vista.get('[aria-label="Comprobante del viaje"]');

      expect(comprobante.text()).toContain('Viaje completado');
      expect(comprobante.text()).toContain('Confirmando el pago');
      expect(comprobante.text()).not.toMatch(/Pago aprobado|Referencia del pago/);
    });

    it('mientras el viaje está en curso no muestra el comprobante', async () => {
      servidor.viajeFinalizado = viajeDePrueba({ id: 'v1', estado: 'en_curso' });
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      await botonPedir(vista).trigger('click');
      await vaciarPromesas();
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'en_curso' });
      await vaciarPromesas();

      expect(vista.find('[aria-label="Comprobante del viaje"]').exists()).toBe(false);
    });

    it('si ningún chofer aceptó lo dice con claridad', async () => {
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /viajes': { items: [] },
        'GET /choferes/cercanos': { radioM: 2000, items: servidor.cercanos },
        'POST /viajes/estimacion': estimacionDePrueba(),
        'POST /viajes': viajeDePrueba({ id: 'v1' }),
        'GET /viajes/v1': viajeDePrueba({ id: 'v1', estado: 'sin_choferes_disponibles' }),
      });
      const vista = await montarVista();
      await elegirDestinoYEstimar(vista);
      await botonPedir(vista).trigger('click');
      await vaciarPromesas();
      await seguidores[0].opciones.alEstado({ viajeId: 'v1', estado: 'sin_choferes_disponibles' });
      await vaciarPromesas();

      expect(vista.text()).toContain('Ningún chofer disponible');
      expect(vista.text()).toContain('Sin choferes disponibles');
    });
  });
});
