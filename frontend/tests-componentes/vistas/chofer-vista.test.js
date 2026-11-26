import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapaVivo from '../../src/components/mapa-vivo.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import ChoferVista from '../../src/views/chofer-vista.vue';
import { avanzar, vaciarPromesas } from '../apoyo/asincronia.js';
import { CENTRO, perfilDeChofer, viajeDePrueba, viajeFinalizadoDePrueba, zonaDePrueba } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const AHORA = new Date('2030-01-01T10:00:00.000Z');
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SIN_PERFIL = new ErrorApi({ estado: 404, codigo: 'NO_ENCONTRADO', mensaje: 'Todavía no cargaste tu perfil' });

let servidor;

const botonDe = (vista, texto) => vista.findAll('button').find((boton) => boton.text() === texto);
const interruptor = (vista) => vista.get('input.toggle[aria-label="Disponible para recibir viajes"]');
const campoDeMotivo = (vista) => vista.get('input[placeholder="Motivo (obligatorio)"]');
const botonCancelarDelViaje = (vista) => vista.get('details button');
const venceEn = (segundos) => new Date(AHORA.getTime() + segundos * 1000).toISOString();
const oferta = (segundos, id = 'v1') => ({ viajeId: id, origen: { ...CENTRO }, destino: { lat: CENTRO.lat + 0.01, lng: CENTRO.lng }, precioEstimadoCent: 85000, venceEn: venceEn(segundos) });

async function montarVista() {
  vi.setSystemTime(AHORA);
  const vista = montar(ChoferVista);
  await vaciarPromesas();
  return vista;
}

describe('chofer-vista', () => {
  beforeEach(() => {
    iniciarSesionDePrueba('chofer');
    servidor = { perfil: perfilDeChofer({ habilitado: true, disponible: false }), ofertas: [], viajes: [] };
    simularRutas(pedir, {
      'GET /zonas': { items: [zonaDePrueba()] },
      'GET /choferes/yo': () => servidor.perfil,
      'GET /choferes/yo/ofertas': () => ({ items: servidor.ofertas }),
      'GET /viajes': () => ({ items: servidor.viajes }),
      'POST /ubicaciones': {},
      'PUT /choferes/yo/perfil': ({ opciones }) => ({ ...perfilDeChofer({ habilitado: false }), ...opciones.cuerpo }),
      'PUT /choferes/yo/disponibilidad': ({ opciones }) => ({ ...servidor.perfil, disponible: opciones.cuerpo.disponible }),
      'POST /viajes/:id/aceptar': () => {
        servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'asignado' })];
        servidor.ofertas = [];
        return {};
      },
      'POST /viajes/:id/en-camino': {},
      'POST /viajes/:id/iniciar': {},
      'POST /viajes/:id/cancelar': {},
      'POST /viajes/:id/finalizar': () => {
        servidor.viajes = [];
        return viajeFinalizadoDePrueba();
      },
    });
  });

  describe('el botón de acción del viaje', () => {
    it.each([
      ['asignado', 'Voy en camino', '/viajes/v1/en-camino'],
      ['chofer_en_camino', 'Iniciar viaje', '/viajes/v1/iniciar'],
      ['en_curso', 'Finalizar viaje', '/viajes/v1/finalizar'],
    ])('con el viaje %s ofrece "%s" y llama a %s', async (estado, texto, ruta) => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado })];
      const vista = await montarVista();

      const accion = botonDe(vista, texto);
      expect(accion).toBeDefined();
      const otrasAcciones = ['Voy en camino', 'Iniciar viaje', 'Finalizar viaje'].filter((otra) => otra !== texto);
      for (const otra of otrasAcciones) expect(botonDe(vista, otra), otra).toBeUndefined();

      await accion.trigger('click');
      await vaciarPromesas();
      expect(llamadasA(pedir, 'POST', ruta)).toHaveLength(1);
    });

    it('finalizar muestra el comprobante con el cobro aprobado y se puede cerrar con "Listo"', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'en_curso' })];
      const vista = await montarVista();
      await botonDe(vista, 'Finalizar viaje').trigger('click');
      await vaciarPromesas();

      const comprobante = vista.get('[aria-label="Comprobante del viaje"]');
      expect(comprobante.text()).toContain('Cobro aprobado');
      expect(comprobante.text()).toContain('ref-abc123');
      await botonDe(vista, 'Listo').trigger('click');
      expect(vista.find('[aria-label="Comprobante del viaje"]').exists()).toBe(false);
    });

    it('sin viaje no hay botón de acción', async () => {
      const vista = await montarVista();
      for (const texto of ['Voy en camino', 'Iniciar viaje', 'Finalizar viaje']) expect(botonDe(vista, texto), texto).toBeUndefined();
    });
  });

  describe('cancelar el viaje', () => {
    beforeEach(() => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'chofer_en_camino' })];
    });

    it('exige un motivo: vacío o solo con espacios deja el botón deshabilitado', async () => {
      const vista = await montarVista();
      expect(botonCancelarDelViaje(vista).attributes('disabled')).toBeDefined();

      await campoDeMotivo(vista).setValue('     ');
      expect(botonCancelarDelViaje(vista).attributes('disabled')).toBeDefined();

      await campoDeMotivo(vista).setValue('Se pinchó una goma');
      expect(botonCancelarDelViaje(vista).attributes('disabled')).toBeUndefined();
    });

    it('con motivo cancela mandando el texto sin espacios sobrantes y una clave de idempotencia', async () => {
      const vista = await montarVista();
      await campoDeMotivo(vista).setValue('  Se pinchó una goma ');
      await botonCancelarDelViaje(vista).trigger('click');
      await vaciarPromesas();

      expect(pedir).toHaveBeenCalledWith('trips', 'POST', '/viajes/v1/cancelar', {
        token: TOKEN_DE_PRUEBA, cuerpo: { motivo: 'Se pinchó una goma' }, clave: expect.stringMatching(UUID_V4),
      });
    });

    it('si el servidor rechaza la cancelación muestra el mensaje en español', async () => {
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /choferes/yo': () => servidor.perfil,
        'GET /choferes/yo/ofertas': { items: [] },
        'GET /viajes': () => ({ items: servidor.viajes }),
        'POST /viajes/v1/cancelar': new ErrorApi({ estado: 409, codigo: 'TRANSICION_INVALIDA', mensaje: 'Transición inválida' }),
      });
      const vista = await montarVista();
      await campoDeMotivo(vista).setValue('Motivo');
      await botonCancelarDelViaje(vista).trigger('click');
      await vaciarPromesas();

      expect(vista.get('[role="alert"]').text()).toBe('Ese viaje ya no se puede modificar.');
    });
  });

  describe('el interruptor de disponibilidad', () => {
    it('queda deshabilitado si el administrador todavía no habilitó al chofer y lo explica', async () => {
      servidor.perfil = perfilDeChofer({ habilitado: false });
      const vista = await montarVista();

      expect(interruptor(vista).attributes('disabled')).toBeDefined();
      expect(vista.text()).toContain('Un administrador todavía no habilitó tu cuenta');
    });

    it('habilitado, activarlo manda la disponibilidad al servidor', async () => {
      const vista = await montarVista();
      expect(interruptor(vista).attributes('disabled')).toBeUndefined();

      await interruptor(vista).setValue(true);
      await vaciarPromesas();

      expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/choferes/yo/disponibilidad', { token: TOKEN_DE_PRUEBA, cuerpo: { disponible: true } });
      expect(vista.text()).toContain('Esperando viajes cerca tuyo');
    });

    it('habilitado pero desconectado invita a activar "Disponible"', async () => {
      const vista = await montarVista();
      expect(vista.text()).toContain('Activá "Disponible" para recibir ofertas de viaje.');
    });

    it('con un viaje en marcha el interruptor no se ofrece', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'asignado' })];
      const vista = await montarVista();
      expect(vista.find('input.toggle').exists()).toBe(false);
    });
  });

  describe('la posición del chofer', () => {
    it('muestra las coordenadas y cuándo se envió la última posición', async () => {
      servidor.perfil = perfilDeChofer({ habilitado: true, disponible: true });
      const vista = await montarVista();
      await vista.findComponent(MapaVivo).vm.$emit('elegir', { lat: -27.45123, lng: -58.98671 });
      await vaciarPromesas();

      expect(vista.text()).toContain('Tu posición: -27.45123, -58.98671');
      expect(vista.text()).toContain('enviada hace 0 s');

      await interruptor(vista).setValue(false);
      await vaciarPromesas();
      await avanzar(5000);
      expect(vista.text()).toMatch(/enviada hace [4-6] s/);
    });

    it('disponible y sin haber enviado todavía lo dice, y desconectado no muestra el envío', async () => {
      servidor.perfil = perfilDeChofer({ habilitado: true, disponible: true });
      const vista = await montarVista();
      expect(vista.text()).toContain('todavía sin enviar');

      servidor.perfil = perfilDeChofer({ habilitado: true, disponible: false });
      const desconectado = await montarVista();
      expect(desconectado.text()).not.toContain('todavía sin enviar');
    });
  });

  describe('el perfil', () => {
    it('sin perfil (404) muestra el formulario del vehículo y nada más', async () => {
      servidor.perfil = SIN_PERFIL;
      const vista = await montarVista();

      expect(vista.find('form').exists()).toBe(true);
      expect(vista.text()).toContain('Cargá los datos de tu vehículo para empezar.');
      expect(vista.find('input.toggle').exists()).toBe(false);
      expect(vista.find('[role="alert"]').exists()).toBe(false);
    });

    it('al guardar envía los datos sin espacios sobrantes y pasa a mostrar la pantalla de trabajo', async () => {
      servidor.perfil = SIN_PERFIL;
      const vista = await montarVista();
      const [nombre, patente, modelo] = vista.findAll('form input');
      await nombre.setValue('  Marcos Gómez ');
      await patente.setValue(' AB123CD ');
      await modelo.setValue('Fiat Cronos  ');
      await vista.get('form').trigger('submit');
      await vaciarPromesas();

      expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/choferes/yo/perfil', {
        token: TOKEN_DE_PRUEBA, cuerpo: { nombre: 'Marcos Gómez', patente: 'AB123CD', modelo: 'Fiat Cronos' },
      });
      expect(vista.find('form').exists()).toBe(false);
      expect(vista.text()).toContain('Marcos Gómez · Fiat Cronos · AB123CD');
    });

    it('editar el vehículo abre el formulario con los datos actuales y cancelar lo cierra', async () => {
      const vista = await montarVista();
      await botonDe(vista, 'Editar mi vehículo').trigger('click');
      expect(vista.findAll('form input').map((campo) => campo.element.value)).toEqual(['Marcos Gómez', 'AB123CD', 'Fiat Cronos']);

      await botonDe(vista, 'Cancelar').trigger('click');
      expect(vista.find('form').exists()).toBe(false);
    });
  });

  describe('las ofertas', () => {
    it('muestran el precio y una cuenta regresiva que baja con el tiempo', async () => {
      servidor.ofertas = [oferta(12)];
      const vista = await montarVista();
      expect(vista.text()).toContain('$ 850,00');
      expect(vista.text()).toContain('vence en 12 s');

      await avanzar(5000);
      expect(vista.text()).toContain('vence en 7 s');
    });

    it('al llegar a cero la oferta ya no se puede aceptar', async () => {
      servidor.ofertas = [oferta(3)];
      const vista = await montarVista();
      expect(botonDe(vista, 'Aceptar viaje').attributes('disabled')).toBeUndefined();

      await avanzar(3000);
      expect(vista.text()).toContain('vence en 0 s');
      expect(botonDe(vista, 'Aceptar viaje').attributes('disabled')).toBeDefined();
    });

    it('la barra de progreso nunca supera los 20 segundos de una oferta', async () => {
      servidor.ofertas = [oferta(35)];
      const vista = await montarVista();
      expect(vista.get('progress').attributes('value')).toBe('20');

      await avanzar(25000);
      expect(vista.get('progress').attributes('value')).toBe('10');
    });

    it('aceptar manda una clave de idempotencia y la pantalla pasa al viaje asignado', async () => {
      servidor.ofertas = [oferta(15)];
      const vista = await montarVista();
      await botonDe(vista, 'Aceptar viaje').trigger('click');
      await vaciarPromesas();

      const [, , , opciones] = llamadasA(pedir, 'POST', '/viajes/v1/aceptar')[0];
      expect(opciones.clave).toMatch(UUID_V4);
      expect(vista.text()).toContain('Viaje en curso');
      expect(botonDe(vista, 'Voy en camino')).toBeDefined();
      expect(botonDe(vista, 'Aceptar viaje')).toBeUndefined();
    });

    it('con un viaje en marcha no se muestran más ofertas', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'asignado' })];
      servidor.ofertas = [oferta(15, 'v2')];
      const vista = await montarVista();
      expect(botonDe(vista, 'Aceptar viaje')).toBeUndefined();
    });
  });

  describe('el mapa', () => {
    it('sin viaje deja tocar para cambiar la posición y la envía enseguida', async () => {
      const vista = await montarVista();
      const mapa = vista.findComponent(MapaVivo);
      expect(mapa.props('seleccionable')).toBe(true);

      mapa.vm.$emit('elegir', { lat: -27.46, lng: -58.99 });
      await vaciarPromesas();

      expect(pedir).toHaveBeenCalledWith('location', 'POST', '/ubicaciones', { token: TOKEN_DE_PRUEBA, cuerpo: { lat: -27.46, lng: -58.99 } });
      expect(mapa.props('choferes')).toEqual([{ id: 'yo', etiqueta: 'Yo', lat: -27.46, lng: -58.99 }]);
    });

    it('con viaje sigue el recorrido, marca retiro y destino y no deja mover la posición', async () => {
      servidor.viajes = [viajeDePrueba({ id: 'v1', estado: 'asignado' })];
      const vista = await montarVista();
      const mapa = vista.findComponent(MapaVivo);

      expect(mapa.props('seguir')).toBe(true);
      expect(mapa.props('seleccionable')).toBe(false);
      expect(mapa.props('pines').map((pin) => pin.etiqueta)).toEqual(['Retiro', 'Destino']);
    });

    it('con una oferta pendiente muestra el retiro y el destino de la primera', async () => {
      servidor.ofertas = [oferta(15)];
      const vista = await montarVista();
      expect(vista.findComponent(MapaVivo).props('pines').map((pin) => pin.etiqueta)).toEqual(['Retiro', 'Destino']);
    });
  });
});
