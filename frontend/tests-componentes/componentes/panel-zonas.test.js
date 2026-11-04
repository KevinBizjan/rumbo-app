import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapaVivo from '../../src/components/mapa-vivo.vue';
import PanelZonas from '../../src/components/panel-zonas.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { vaciarPromesas } from '../apoyo/asincronia.js';
import { CENTRO, zonaDePrueba } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const OTRO_CENTRO = { lat: -27.47, lng: -58.83 };
const ZONAS = () => [
  zonaDePrueba({ id: 'z1', nombre: 'Centro', radioM: 3000, activa: true }),
  zonaDePrueba({ id: 'z2', nombre: 'Costanera', centro: { ...OTRO_CENTRO }, radioM: 1500, activa: false }),
];

const nombre = (panel) => panel.get('input[maxlength="100"]');
const radio = (panel) => panel.get('input[type="number"]');
const activa = (panel) => panel.get('input[type="checkbox"]');
const zonasDelMapa = (panel) => panel.findComponent(MapaVivo).props('zonas');
const tocarMapa = (panel, punto) => panel.findComponent(MapaVivo).vm.$emit('elegir', punto);
const elegirZona = (panel, texto) => panel.findAll('ul button').find((boton) => boton.text().includes(texto)).trigger('click');

async function montarPanel(respuestasExtra = {}) {
  simularRutas(pedir, {
    'GET /admin/zonas': () => ({ items: ZONAS() }),
    'PUT /admin/zonas/:id': ({ ruta, opciones }) => ({ id: ruta.split('/').at(-1), ...opciones.cuerpo }),
    ...respuestasExtra,
  });
  const panel = montar(PanelZonas);
  await vaciarPromesas();
  return panel;
}

describe('panel-zonas', () => {
  beforeEach(() => iniciarSesionDePrueba('administrador'));

  it('lista las zonas con su radio y su estado, y selecciona la primera', async () => {
    const panel = await montarPanel();
    const items = panel.findAll('ul li');
    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain('Radio 3 km');
    expect(items[0].text()).toContain('Activa');
    expect(items[1].text()).toContain('Radio 1.5 km');
    expect(items[1].text()).toContain('Inactiva');
    expect(nombre(panel).element.value).toBe('Centro');
  });

  it('elegir otra zona carga sus datos en el formulario', async () => {
    const panel = await montarPanel();
    await elegirZona(panel, 'Costanera');
    expect(nombre(panel).element.value).toBe('Costanera');
    expect(radio(panel).element.value).toBe('1500');
    expect(activa(panel).element.checked).toBe(false);
  });

  it('tocar el mapa mueve el centro de la zona seleccionada y de ninguna otra', async () => {
    const panel = await montarPanel();
    await tocarMapa(panel, { lat: -27.5, lng: -59.0, extra: 'se ignora' });

    expect(panel.text()).toContain('Centro: -27.5000, -59.0000');
    expect(zonasDelMapa(panel)[0].centro).toEqual({ lat: -27.5, lng: -59.0 });
    expect(zonasDelMapa(panel)[1].centro).toEqual(OTRO_CENTRO);
  });

  it('después de elegir otra zona, tocar el mapa mueve esa zona', async () => {
    const panel = await montarPanel();
    await elegirZona(panel, 'Costanera');
    await tocarMapa(panel, { lat: -27.6, lng: -58.7 });

    expect(zonasDelMapa(panel)[1].centro).toEqual({ lat: -27.6, lng: -58.7 });
    expect(zonasDelMapa(panel)[0].centro).toEqual(CENTRO);
  });

  it('sin zonas el mapa no es seleccionable y tocarlo no rompe nada', async () => {
    const panel = await montarPanel({ 'GET /admin/zonas': { items: [] } });
    expect(panel.findComponent(MapaVivo).props('seleccionable')).toBe(false);
    await tocarMapa(panel, { lat: -27.5, lng: -59.0 });
    expect(panel.find('form').exists()).toBe(false);
  });

  it('guarda la zona seleccionada con el nombre sin espacios, el radio como número y el centro movido', async () => {
    const panel = await montarPanel();
    await tocarMapa(panel, { lat: -27.5, lng: -59.0 });
    await nombre(panel).setValue('  Centro nuevo ');
    await radio(panel).setValue('3500');
    await activa(panel).setValue(false);
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/admin/zonas/z1', {
      token: TOKEN_DE_PRUEBA,
      cuerpo: { nombre: 'Centro nuevo', centro: { lat: -27.5, lng: -59.0 }, radioM: 3500, activa: false },
    });
  });

  it('tras guardar avisa, vuelve a cargar las zonas y deja seleccionada la misma', async () => {
    const panel = await montarPanel();
    await elegirZona(panel, 'Centro');
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="status"]').text()).toBe('Zona "Centro" guardada.');
    expect(llamadasA(pedir, 'GET', '/admin/zonas')).toHaveLength(2);
    expect(nombre(panel).element.value).toBe('Centro');
  });

  it('agregar una zona la crea con valores iniciales sobre el centro de la primera y la selecciona', async () => {
    const panel = await montarPanel();
    await panel.get('button.btn-outline').trigger('click');

    expect(panel.findAll('ul li')).toHaveLength(3);
    expect(nombre(panel).element.value).toBe('Zona nueva');
    expect(radio(panel).element.value).toBe('3000');
    expect(zonasDelMapa(panel)[2].centro).toEqual(CENTRO);
  });

  it('la zona nueva se guarda con un id uuid en la ruta', async () => {
    const panel = await montarPanel();
    await panel.get('button.btn-outline').trigger('click');
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    const guardadas = pedir.mock.calls.filter(([, metodo]) => metodo === 'PUT');
    expect(guardadas).toHaveLength(1);
    expect(guardadas[0][2]).toMatch(/^\/admin\/zonas\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('si el servidor rechaza la zona muestra su mensaje en español y no avisa que guardó', async () => {
    const panel = await montarPanel({
      'PUT /admin/zonas/:id': new ErrorApi({ estado: 422, codigo: 'ZONA_INVALIDA', mensaje: 'El radio es demasiado grande' }),
    });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toBe('El radio es demasiado grande.');
    expect(panel.text()).not.toContain('ZONA_INVALIDA');
    expect(panel.find('[role="status"]').exists()).toBe(false);
  });
});
