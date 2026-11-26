import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapaVivo from '../../src/components/mapa-vivo.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import OperadorVista from '../../src/views/operador-vista.vue';
import { avanzar, vaciarPromesas } from '../apoyo/asincronia.js';
import { CENTRO, viajeDePrueba, zonaDePrueba } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const REFRESCO_MS = 3000;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const idDe = (numero) => `aaaa000${numero}-0000-4000-8000-000000000000`;
const chofer = (id, nombre, posicion) => ({ id, nombre, modelo: 'Fiat Cronos', patente: 'AB123CD', posicion });

const VIAJES = () => [
  viajeDePrueba({ id: idDe(1), estado: 'solicitado' }),
  viajeDePrueba({ id: idDe(2), estado: 'asignado', chofer: chofer('c1', 'Marcos', { lat: CENTRO.lat + 0.001, lng: CENTRO.lng }) }),
  viajeDePrueba({ id: idDe(3), estado: 'en_curso', chofer: chofer('c2', 'Lucía', { lat: CENTRO.lat, lng: CENTRO.lng + 0.002 }) }),
  viajeDePrueba({ id: idDe(4), estado: 'programado', programadoPara: '2030-06-01T13:30:00.000Z' }),
  viajeDePrueba({ id: idDe(5), estado: 'chofer_en_camino', chofer: chofer('c3', 'Pedro', null) }),
];

let servidor;

const tarjetas = (vista) => vista.findAll('ul > li');
const tarjeta = (vista, numero) => tarjetas(vista).find((item) => item.text().includes(`Viaje ${idDe(numero).slice(0, 8)}`));
const abrir = (vista, numero) => tarjeta(vista, numero).get('button').trigger('click');
const campoDeMotivo = (vista) => vista.get('input[placeholder^="Motivo"]');
const botonCancelar = (vista) => vista.findAll('button').find((boton) => boton.text() === 'Cancelar este viaje');
const contador = (vista, titulo) => vista.findAll('.stat').find((stat) => stat.get('.stat-title').text() === titulo).get('.stat-value').text();
const consultas = () => llamadasA(pedir, 'GET', '/operador/viajes');

async function montarVista() {
  const vista = montar(OperadorVista);
  await vaciarPromesas();
  return vista;
}

describe('operador-vista', () => {
  beforeEach(() => {
    iniciarSesionDePrueba('operador');
    servidor = { viajes: VIAJES() };
    simularRutas(pedir, {
      'GET /zonas': { items: [zonaDePrueba()] },
      'GET /operador/viajes': ({ ruta }) => {
        const estado = new URL(ruta, 'http://prueba').searchParams.get('estado');
        return structuredClone({ items: estado === null ? servidor.viajes : servidor.viajes.filter((viaje) => viaje.estado === estado) });
      },
      'POST /viajes/:id/cancelar': ({ ruta }) => {
        servidor.viajes = servidor.viajes.filter((viaje) => !ruta.includes(viaje.id));
        return {};
      },
    });
  });

  describe('el tablero', () => {
    it('cuenta los viajes en marcha, los que buscan chofer y los agendados', async () => {
      const vista = await montarVista();
      expect(contador(vista, 'En marcha')).toBe('3');
      expect(contador(vista, 'Buscando')).toBe('1');
      expect(contador(vista, 'Agendados')).toBe('1');
    });

    it('lista cada viaje con su estado, su chofer o que no tiene, y el precio', async () => {
      const vista = await montarVista();
      expect(tarjetas(vista)).toHaveLength(5);
      expect(tarjeta(vista, 1).text()).toContain('Sin chofer asignado');
      expect(tarjeta(vista, 1).text()).toContain('Buscando chofer');
      expect(tarjeta(vista, 2).text()).toContain('Marcos · Fiat Cronos');
      expect(tarjeta(vista, 3).text()).toContain('$ 850,00');
      expect(tarjeta(vista, 4).text()).toContain('Para el');
    });

    it('sin viajes abiertos lo dice', async () => {
      servidor.viajes = [];
      const vista = await montarVista();
      expect(vista.text()).toContain('No hay viajes abiertos ahora.');
    });

    it('si falla la consulta muestra el mensaje en español', async () => {
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /operador/viajes': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }),
      });
      const vista = await montarVista();
      expect(vista.get('[role="alert"]').text()).toBe('No hay conexión con el servidor. Revisá que esté funcionando.');
    });
  });

  describe('el mapa', () => {
    it('dibuja solo a los choferes que informaron su posición', async () => {
      const vista = await montarVista();
      const choferes = vista.findComponent(MapaVivo).props('choferes');
      expect(choferes.map((punto) => punto.etiqueta)).toEqual(['Marcos', 'Lucía']);
      expect(choferes[0]).toMatchObject({ id: 'c1', lat: CENTRO.lat + 0.001, lng: CENTRO.lng });
    });

    it('al abrir un viaje marca su origen y su destino, y al abrirlo de nuevo los quita', async () => {
      const vista = await montarVista();
      expect(vista.findComponent(MapaVivo).props('pines')).toEqual([]);

      await abrir(vista, 2);
      expect(vista.findComponent(MapaVivo).props('pines').map((pin) => pin.tipo)).toEqual(['origen', 'destino']);

      await abrir(vista, 2);
      expect(vista.findComponent(MapaVivo).props('pines')).toEqual([]);
    });
  });

  describe('el filtro por estado', () => {
    it('ofrece "Todos" y solo los estados que todavía pueden cambiar', async () => {
      const vista = await montarVista();
      expect(vista.findAll('select option').map((opcion) => opcion.text())).toEqual([
        'Todos los estados', 'Programado', 'Buscando chofer', 'Chofer asignado', 'Chofer en camino', 'En viaje',
      ]);
    });

    it('al elegir un estado vuelve a consultar con ese estado y muestra solo esos viajes', async () => {
      const vista = await montarVista();
      await vista.get('select').setValue('solicitado');
      await vaciarPromesas();

      expect(pedir).toHaveBeenLastCalledWith('trips', 'GET', '/operador/viajes?estado=solicitado', { token: TOKEN_DE_PRUEBA });
      expect(tarjetas(vista)).toHaveLength(1);
    });

    it('al volver a "Todos" consulta sin estado', async () => {
      const vista = await montarVista();
      await vista.get('select').setValue('en_curso');
      await vaciarPromesas();
      await vista.get('select').setValue('');
      await vaciarPromesas();

      expect(pedir).toHaveBeenLastCalledWith('trips', 'GET', '/operador/viajes', { token: TOKEN_DE_PRUEBA });
      expect(tarjetas(vista)).toHaveLength(5);
    });

    it('la consulta periódica de cada 3 segundos conserva el filtro elegido', async () => {
      const vista = await montarVista();
      await vista.get('select').setValue('asignado');
      await vaciarPromesas();
      await avanzar(REFRESCO_MS);

      expect(pedir).toHaveBeenLastCalledWith('trips', 'GET', '/operador/viajes?estado=asignado', { token: TOKEN_DE_PRUEBA });
    });
  });

  describe('la consulta periódica', () => {
    it('vuelve a consultar cada 3 segundos y se detiene al salir de la pantalla', async () => {
      const vista = await montarVista();
      expect(consultas()).toHaveLength(1);

      await avanzar(REFRESCO_MS - 1);
      expect(consultas()).toHaveLength(1);
      await avanzar(1);
      expect(consultas()).toHaveLength(2);

      vista.unmount();
      await avanzar(REFRESCO_MS * 3);
      expect(consultas()).toHaveLength(2);
    });
  });

  describe('cancelar un viaje', () => {
    it('exige un motivo: sin texto o solo con espacios el botón queda deshabilitado', async () => {
      const vista = await montarVista();
      await abrir(vista, 1);
      expect(botonCancelar(vista).attributes('disabled')).toBeDefined();

      await campoDeMotivo(vista).setValue('   ');
      expect(botonCancelar(vista).attributes('disabled')).toBeDefined();

      await campoDeMotivo(vista).setValue('Pedido duplicado');
      expect(botonCancelar(vista).attributes('disabled')).toBeUndefined();
    });

    it('solo el viaje abierto tiene el formulario de cancelación', async () => {
      const vista = await montarVista();
      expect(botonCancelar(vista)).toBeUndefined();
      await abrir(vista, 1);
      expect(vista.findAll('input[placeholder^="Motivo"]')).toHaveLength(1);
      expect(tarjeta(vista, 1).find('input').exists()).toBe(true);
      expect(tarjeta(vista, 2).find('input').exists()).toBe(false);
    });

    it('cancela mandando el motivo sin espacios sobrantes y una clave, avisa y actualiza la lista', async () => {
      const vista = await montarVista();
      await abrir(vista, 1);
      await campoDeMotivo(vista).setValue('  Pedido duplicado ');
      await botonCancelar(vista).trigger('click');
      await vaciarPromesas();

      const [, , , opciones] = llamadasA(pedir, 'POST', `/viajes/${idDe(1)}/cancelar`)[0];
      expect(opciones.token).toBe(TOKEN_DE_PRUEBA);
      expect(opciones.cuerpo).toEqual({ motivo: 'Pedido duplicado' });
      expect(opciones.clave).toMatch(UUID_V4);
      expect(vista.get('[role="status"]').text()).toBe('Viaje aaaa0001 cancelado.');
      expect(tarjetas(vista)).toHaveLength(4);
      expect(botonCancelar(vista)).toBeUndefined();
    });

    it('si el servidor lo rechaza muestra el mensaje en español y deja el viaje abierto', async () => {
      simularRutas(pedir, {
        'GET /zonas': { items: [zonaDePrueba()] },
        'GET /operador/viajes': () => ({ items: servidor.viajes }),
        'POST /viajes/:id/cancelar': new ErrorApi({ estado: 409, codigo: 'TRANSICION_INVALIDA', mensaje: 'Transición inválida' }),
      });
      const vista = await montarVista();
      await abrir(vista, 3);
      await campoDeMotivo(vista).setValue('Motivo');
      await botonCancelar(vista).trigger('click');
      await vaciarPromesas();

      expect(vista.get('[role="alert"]').text()).toBe('Ese viaje ya no se puede modificar.');
      expect(vista.find('[role="status"]').exists()).toBe(false);
      expect(botonCancelar(vista)).toBeDefined();
    });
  });
});
