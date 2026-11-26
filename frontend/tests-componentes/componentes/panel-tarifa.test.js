import { beforeEach, describe, expect, it, vi } from 'vitest';
import PanelTarifa from '../../src/components/panel-tarifa.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const TARIFA = { baseCent: 50000, porKmCent: 12050, porMinCent: 3000, minimaCent: 80000, distanciaMaxM: 25000 };
const CAMPOS = ['Bajada de bandera', 'Por kilómetro', 'Por minuto', 'Tarifa mínima', 'Distancia máxima'];

const campo = (panel, etiqueta) => panel.get(`input[aria-label="${etiqueta}"]`);
const valores = (panel) => CAMPOS.map((etiqueta) => campo(panel, etiqueta).element.value);
const guardados = () => llamadasA(pedir, 'PUT', '/admin/tarifa');

async function montarPanel(respuestas = {}) {
  simularRutas(pedir, { 'GET /admin/tarifa': TARIFA, 'PUT /admin/tarifa': ({ opciones }) => ({ ...TARIFA, ...opciones.cuerpo }), ...respuestas });
  const panel = montar(PanelTarifa);
  await vaciarPromesas();
  return panel;
}

async function escribir(panel, nuevos) {
  for (const [etiqueta, valor] of Object.entries(nuevos)) await campo(panel, etiqueta).setValue(valor);
}

describe('panel-tarifa', () => {
  beforeEach(() => iniciarSesionDePrueba('administrador'));

  it('muestra los importes en pesos con dos decimales y la distancia en kilómetros', async () => {
    const panel = await montarPanel();
    expect(valores(panel)).toEqual(['500.00', '120.50', '30.00', '800.00', '25']);
    expect(pedir).toHaveBeenCalledWith('trips', 'GET', '/admin/tarifa', { token: TOKEN_DE_PRUEBA });
  });

  it('al guardar convierte a centavos y metros enteros, aceptando coma o punto', async () => {
    const panel = await montarPanel();
    await escribir(panel, {
      'Bajada de bandera': '600,50', 'Por kilómetro': '130', 'Por minuto': '35.5', 'Tarifa mínima': '900', 'Distancia máxima': '12,5',
    });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(pedir).toHaveBeenCalledWith('trips', 'PUT', '/admin/tarifa', {
      token: TOKEN_DE_PRUEBA,
      cuerpo: { baseCent: 60050, porKmCent: 13000, porMinCent: 3550, minimaCent: 90000, distanciaMaxM: 12500 },
    });
  });

  it('tras guardar muestra el aviso y vuelve a mostrar lo que respondió el servidor', async () => {
    const panel = await montarPanel();
    await escribir(panel, { 'Bajada de bandera': '600,5' });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="status"]').text()).toContain('Tarifa guardada');
    expect(campo(panel, 'Bajada de bandera').element.value).toBe('600.50');
  });

  it.each(CAMPOS.slice(0, 4))('rechaza más de dos decimales en "%s", dice cuál es y no llama al servidor', async (etiqueta) => {
    const panel = await montarPanel();
    await escribir(panel, { [etiqueta]: '10.005' });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toBe(`${etiqueta}: escribí un importe válido, con hasta dos decimales.`);
    expect(guardados()).toHaveLength(0);
  });

  it.each(['abc', '-5', '1e3', '1.2.3', ''])('rechaza el importe "%s"', async (texto) => {
    const panel = await montarPanel();
    await escribir(panel, { 'Por minuto': texto });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toContain('Por minuto: escribí un importe válido');
    expect(guardados()).toHaveLength(0);
  });

  it.each(['0', '-3', 'abc', '1.0005', ''])('rechaza la distancia máxima "%s"', async (texto) => {
    const panel = await montarPanel();
    await escribir(panel, { 'Distancia máxima': texto });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toBe('Distancia máxima: escribí una cantidad de kilómetros mayor que cero.');
    expect(guardados()).toHaveLength(0);
  });

  it('acepta el borde de tres decimales en kilómetros (un metro) y lo envía como metros', async () => {
    const panel = await montarPanel();
    await escribir(panel, { 'Distancia máxima': '0.001' });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(guardados()[0][3].cuerpo.distanciaMaxM).toBe(1);
  });

  it('un intento inválido después de guardar bien oculta el aviso de éxito', async () => {
    const panel = await montarPanel();
    await panel.get('form').trigger('submit');
    await vaciarPromesas();
    expect(panel.find('[role="status"]').exists()).toBe(true);

    await escribir(panel, { 'Tarifa mínima': 'mucho' });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.find('[role="status"]').exists()).toBe(false);
    expect(panel.find('[role="alert"]').exists()).toBe(true);
  });

  it('muestra el mensaje en español del servidor y no su código cuando rechaza la tarifa', async () => {
    const panel = await montarPanel({
      'PUT /admin/tarifa': new ErrorApi({ estado: 422, codigo: 'TARIFA_INVALIDA', mensaje: 'La tarifa mínima no puede ser menor que la base' }),
    });
    await panel.get('form').trigger('submit');
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toBe('La tarifa mínima no puede ser menor que la base.');
    expect(panel.text()).not.toContain('TARIFA_INVALIDA');
    expect(panel.find('[role="status"]').exists()).toBe(false);
  });

  it('si no puede cargar la tarifa lo dice en lugar de mostrar el formulario con datos inventados', async () => {
    const panel = await montarPanel({
      'GET /admin/tarifa': new ErrorApi({ estado: 0, codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con trips' }),
    });
    expect(panel.get('[role="alert"]').text()).toBe('No hay conexión con el servidor. Revisá que esté funcionando.');
    expect(valores(panel)).toEqual(['', '', '', '', '']);
  });

  it('mientras guarda deshabilita el botón y lo habilita al terminar', async () => {
    const pendiente = promesaPendiente();
    const panel = await montarPanel({ 'PUT /admin/tarifa': () => pendiente.promesa });
    await panel.get('form').trigger('submit');
    expect(panel.get('button').attributes('disabled')).toBeDefined();

    pendiente.resolver(TARIFA);
    await vaciarPromesas();
    expect(panel.get('button').attributes('disabled')).toBeUndefined();
  });
});
