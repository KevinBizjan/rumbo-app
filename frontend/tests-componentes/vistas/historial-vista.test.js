import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import HistorialVista from '../../src/views/historial-vista.vue';
import { promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { viajeDePrueba } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CURSOR = '2030-01-01T10:00:00.000Z|abc def';
const idDe = (numero) => `bbbb000${numero}-0000-4000-8000-000000000000`;

const PRIMERA_PAGINA = () => ({
  items: [
    viajeDePrueba({ id: idDe(1), estado: 'finalizado', precioFinalCent: 90000, precioEstimadoCent: 85000 }),
    viajeDePrueba({ id: idDe(2), estado: 'programado', programadoPara: '2030-06-01T13:30:00.000Z', precioEstimadoCent: 120000 }),
    viajeDePrueba({ id: idDe(3), estado: 'cancelado_pasajero', motivoCancelacion: 'Me arrepentí' }),
  ],
  siguiente: CURSOR,
});
const SEGUNDA_PAGINA = () => ({ items: [viajeDePrueba({ id: idDe(4), estado: 'finalizado' })], siguiente: null });

let paginas;

const filas = (vista) => vista.findAll('ul > li');
const fila = (vista, numero) => filas(vista).find((item) => item.text().includes(`Viaje ${idDe(numero).slice(0, 8)}`));
const pestana = (vista, texto) => vista.findAll('[role="tab"]').find((candidata) => candidata.text() === texto);
const botonMas = (vista) => vista.findAll('button').find((boton) => boton.text() === 'Ver viajes más antiguos');
const listados = () => llamadasA(pedir, 'GET', '/viajes');

async function montarVista() {
  const vista = montar(HistorialVista);
  await vaciarPromesas();
  return vista;
}

describe('historial-vista', () => {
  beforeEach(() => {
    iniciarSesionDePrueba('pasajero');
    paginas = { primera: PRIMERA_PAGINA(), segunda: SEGUNDA_PAGINA() };
    simularRutas(pedir, {
      'GET /viajes': ({ ruta }) => structuredClone(ruta.includes('desde=') ? paginas.segunda : paginas.primera),
      'POST /viajes/:id/cancelar': {},
    });
  });

  describe('la lista', () => {
    it('muestra el precio final de los viajes terminados y el estimado de los demás', async () => {
      const vista = await montarVista();
      expect(fila(vista, 1).text()).toContain('$ 900,00');
      expect(fila(vista, 2).text()).toContain('$ 1.200,00');
    });

    it('muestra para cuándo es un viaje agendado y el motivo de una cancelación', async () => {
      const vista = await montarVista();
      expect(fila(vista, 2).text()).toContain('Para el');
      expect(fila(vista, 3).text()).toContain('Motivo: Me arrepentí');
      expect(fila(vista, 1).text()).not.toContain('Motivo:');
    });

    it('muestra el motivo como texto y no lo interpreta como HTML', async () => {
      paginas.primera.items[2].motivoCancelacion = '<img src="x" onerror="alert(1)"><b>negrita</b>';
      const vista = await montarVista();

      expect(fila(vista, 3).text()).toContain('<img src="x" onerror="alert(1)"><b>negrita</b>');
      expect(fila(vista, 3).find('img').exists()).toBe(false);
      expect(fila(vista, 3).find('b').exists()).toBe(false);
    });

    it('la primera consulta pide la primera página con el token', async () => {
      await montarVista();
      expect(pedir).toHaveBeenCalledWith('trips', 'GET', '/viajes?limite=10', { token: TOKEN_DE_PRUEBA });
    });

    it('si falla la consulta muestra el mensaje en español', async () => {
      simularRutas(pedir, { 'GET /viajes': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }) });
      const vista = await montarVista();
      expect(vista.get('[role="alert"]').text()).toBe('No hay conexión con el servidor. Revisá que esté funcionando.');
    });
  });

  describe('las pestañas', () => {
    it('"Agendados" muestra solo los viajes programados y "Todos" los muestra a todos', async () => {
      const vista = await montarVista();
      await pestana(vista, 'Agendados').trigger('click');
      expect(filas(vista)).toHaveLength(1);
      expect(fila(vista, 2)).toBeDefined();

      await pestana(vista, 'Todos').trigger('click');
      expect(filas(vista)).toHaveLength(3);
    });

    it('la pestaña activa queda marcada', async () => {
      const vista = await montarVista();
      expect(pestana(vista, 'Todos').classes()).toContain('tab-active');
      await pestana(vista, 'Agendados').trigger('click');
      expect(pestana(vista, 'Agendados').classes()).toContain('tab-active');
      expect(pestana(vista, 'Todos').classes()).not.toContain('tab-active');
    });

    it('sin viajes agendados lo dice, distinto de no haber hecho ningún viaje', async () => {
      paginas.primera = { items: [viajeDePrueba({ id: idDe(1), estado: 'finalizado' })], siguiente: null };
      const vista = await montarVista();
      await pestana(vista, 'Agendados').trigger('click');
      expect(vista.text()).toContain('No tenés viajes agendados.');
    });

    it('sin ningún viaje invita a pedir el primero', async () => {
      paginas.primera = { items: [], siguiente: null };
      const vista = await montarVista();
      expect(vista.text()).toContain('Todavía no hiciste ningún viaje.');
    });
  });

  describe('la paginación', () => {
    it('ofrece ver más solo si el servidor informó una página siguiente', async () => {
      const vista = await montarVista();
      expect(botonMas(vista)).toBeDefined();

      paginas.primera.siguiente = null;
      const sinMas = await montarVista();
      expect(botonMas(sinMas)).toBeUndefined();
    });

    it('pide la página siguiente con el cursor codificado y agrega los viajes al final', async () => {
      const vista = await montarVista();
      await botonMas(vista).trigger('click');
      await vaciarPromesas();

      expect(pedir).toHaveBeenLastCalledWith(
        'trips', 'GET', `/viajes?limite=10&desde=${encodeURIComponent(CURSOR)}`, { token: TOKEN_DE_PRUEBA },
      );
      expect(filas(vista)).toHaveLength(4);
      expect(filas(vista).at(-1).text()).toContain(`Viaje ${idDe(4).slice(0, 8)}`);
    });

    it('cuando no quedan más páginas el botón desaparece', async () => {
      const vista = await montarVista();
      await botonMas(vista).trigger('click');
      await vaciarPromesas();
      expect(botonMas(vista)).toBeUndefined();
    });

    it('mientras carga la página siguiente el botón queda deshabilitado', async () => {
      const vista = await montarVista();
      const pendiente = promesaPendiente();
      simularRutas(pedir, { 'GET /viajes': () => pendiente.promesa });
      await botonMas(vista).trigger('click');
      expect(botonMas(vista).attributes('disabled')).toBeDefined();

      pendiente.resolver(SEGUNDA_PAGINA());
      await vaciarPromesas();
      expect(listados()).toHaveLength(2);
    });
  });

  describe('cancelar', () => {
    it.each([
      ['programado', true],
      ['solicitado', true],
      ['asignado', true],
      ['chofer_en_camino', true],
      ['en_curso', false],
      ['finalizado', false],
      ['cancelado_chofer', false],
      ['sin_choferes_disponibles', false],
    ])('con el viaje %s el botón de cancelar aparece: %s', async (estado, cancelable) => {
      paginas.primera = { items: [viajeDePrueba({ id: idDe(1), estado })], siguiente: null };
      const vista = await montarVista();
      const botonDeCancelar = vista.findAll('button').find((boton) => boton.text() === 'Cancelar viaje');
      expect(botonDeCancelar !== undefined).toBe(cancelable);
    });

    it('un viaje en curso ofrece verlo en el mapa y uno agendado todavía no', async () => {
      paginas.primera = {
        items: [viajeDePrueba({ id: idDe(1), estado: 'en_curso' }), viajeDePrueba({ id: idDe(2), estado: 'programado' })],
        siguiente: null,
      };
      const vista = await montarVista();
      expect(fila(vista, 1).find('a').attributes('href')).toBe('/pasajero');
      expect(fila(vista, 2).find('a').exists()).toBe(false);
    });

    it('cancela con cuerpo vacío y una clave de idempotencia, avisa y vuelve a cargar la primera página', async () => {
      const vista = await montarVista();
      await fila(vista, 2).findAll('button').find((boton) => boton.text() === 'Cancelar viaje').trigger('click');
      await vaciarPromesas();

      const [, , , opciones] = llamadasA(pedir, 'POST', `/viajes/${idDe(2)}/cancelar`)[0];
      expect(opciones).toMatchObject({ token: TOKEN_DE_PRUEBA, cuerpo: {} });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(vista.get('[role="status"]').text()).toBe('Cancelaste el viaje bbbb0002.');
      expect(listados()).toHaveLength(2);
      expect(listados()[1][2]).toBe('/viajes?limite=10');
    });

    it('si el servidor rechaza la cancelación muestra el mensaje en español', async () => {
      simularRutas(pedir, {
        'GET /viajes': () => PRIMERA_PAGINA(),
        'POST /viajes/:id/cancelar': new ErrorApi({ estado: 409, codigo: 'TRANSICION_INVALIDA', mensaje: 'Transición inválida' }),
      });
      const vista = await montarVista();
      await fila(vista, 2).findAll('button').find((boton) => boton.text() === 'Cancelar viaje').trigger('click');
      await vaciarPromesas();

      expect(vista.get('[role="alert"]').text()).toBe('Ese viaje ya no se puede modificar.');
      expect(vista.find('[role="status"]').exists()).toBe(false);
    });
  });
});
