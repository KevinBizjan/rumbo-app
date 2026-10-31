import { beforeEach, describe, expect, it, vi } from 'vitest';
import PanelChoferes from '../../src/components/panel-choferes.vue';
import { ErrorApi, pedir } from '../../src/lib/api.js';
import { promesaPendiente, vaciarPromesas } from '../apoyo/asincronia.js';
import { perfilDeChofer } from '../apoyo/datos.js';
import { iniciarSesionDePrueba, montar, TOKEN_DE_PRUEBA } from '../apoyo/montar.js';
import { llamadasA, simularRutas } from '../apoyo/rutas.js';

vi.mock('../../src/lib/api.js', async (importarOriginal) => ({ ...(await importarOriginal()), pedir: vi.fn() }));

const CHOFERES = () => [
  perfilDeChofer({ id: 'c1', nombre: 'Marcos', habilitado: true, disponible: true }),
  perfilDeChofer({ id: 'c2', nombre: 'Lucía', habilitado: true, disponible: false }),
  perfilDeChofer({ id: 'c3', nombre: 'Pedro', habilitado: false, disponible: false }),
];

const interruptor = (panel, nombre) => panel.get(`input[aria-label="Habilitar a ${nombre}"]`);
const contador = (panel, titulo) => panel.findAll('.stat').find((stat) => stat.get('.stat-title').text() === titulo).get('.stat-value').text();
const cambios = () => llamadasA(pedir, 'PATCH', '/choferes/c3/habilitacion');

async function montarPanel(respuestasExtra = {}) {
  const choferes = CHOFERES();
  simularRutas(pedir, {
    'GET /choferes': ({ ruta }) => {
      const filtro = new URL(ruta, 'http://prueba').searchParams.get('habilitado');
      return structuredClone({ items: filtro === null ? choferes : choferes.filter((chofer) => String(chofer.habilitado) === filtro) });
    },
    'PATCH /choferes/c1/habilitacion': ({ opciones }) => Object.assign(choferes[0], opciones.cuerpo),
    'PATCH /choferes/c3/habilitacion': ({ opciones }) => Object.assign(choferes[2], opciones.cuerpo),
    ...respuestasExtra,
  });
  const panel = montar(PanelChoferes);
  await vaciarPromesas();
  return panel;
}

describe('panel-choferes', () => {
  beforeEach(() => iniciarSesionDePrueba('administrador'));

  it('lista a los choferes con su vehículo y su estado', async () => {
    const panel = await montarPanel();
    const filas = panel.findAll('tbody tr');
    expect(filas).toHaveLength(3);
    expect(filas[0].text()).toContain('Marcos');
    expect(filas[0].text()).toContain('Fiat Cronos');
    expect(filas[0].text()).toContain('AB123CD');
    expect(filas[0].text()).toContain('Disponible');
    expect(filas[1].text()).toContain('Desconectado');
  });

  it('cuenta choferes, habilitados y disponibles', async () => {
    const panel = await montarPanel();
    expect(contador(panel, 'Choferes')).toBe('3');
    expect(contador(panel, 'Habilitados')).toBe('2');
    expect(contador(panel, 'Disponibles')).toBe('1');
  });

  it('el interruptor refleja si el chofer está habilitado', async () => {
    const panel = await montarPanel();
    expect(interruptor(panel, 'Marcos').element.checked).toBe(true);
    expect(interruptor(panel, 'Pedro').element.checked).toBe(false);
  });

  it('activar el interruptor de un chofer sin habilitar llama a PATCH con habilitado true', async () => {
    const panel = await montarPanel();
    await interruptor(panel, 'Pedro').setValue(true);
    await vaciarPromesas();
    expect(pedir).toHaveBeenCalledWith('trips', 'PATCH', '/choferes/c3/habilitacion', { token: TOKEN_DE_PRUEBA, cuerpo: { habilitado: true } });
  });

  it('desactivar el interruptor de un chofer habilitado llama a PATCH con habilitado false', async () => {
    const panel = await montarPanel();
    await interruptor(panel, 'Marcos').setValue(false);
    await vaciarPromesas();
    expect(pedir).toHaveBeenCalledWith('trips', 'PATCH', '/choferes/c1/habilitacion', { token: TOKEN_DE_PRUEBA, cuerpo: { habilitado: false } });
  });

  it('después de cambiar vuelve a pedir la lista y actualiza los contadores', async () => {
    const panel = await montarPanel();
    await interruptor(panel, 'Pedro').setValue(true);
    await vaciarPromesas();
    expect(llamadasA(pedir, 'GET', '/choferes')).toHaveLength(2);
    expect(contador(panel, 'Habilitados')).toBe('3');
  });

  it('mientras cambia a un chofer deshabilita su interruptor y no el de los demás', async () => {
    const pendiente = promesaPendiente();
    const panel = await montarPanel({ 'PATCH /choferes/c3/habilitacion': () => pendiente.promesa });
    await interruptor(panel, 'Pedro').setValue(true);

    expect(interruptor(panel, 'Pedro').attributes('disabled')).toBeDefined();
    expect(interruptor(panel, 'Marcos').attributes('disabled')).toBeUndefined();

    pendiente.resolver({});
    await vaciarPromesas();
    expect(interruptor(panel, 'Pedro').attributes('disabled')).toBeUndefined();
  });

  it('el filtro vuelve a pedir la lista con el valor elegido', async () => {
    const panel = await montarPanel();
    await panel.get('select').setValue('true');
    await vaciarPromesas();
    expect(pedir).toHaveBeenLastCalledWith('trips', 'GET', '/choferes?habilitado=true', { token: TOKEN_DE_PRUEBA });
    expect(panel.findAll('tbody tr')).toHaveLength(2);

    await panel.get('select').setValue('');
    await vaciarPromesas();
    expect(pedir).toHaveBeenLastCalledWith('trips', 'GET', '/choferes', { token: TOKEN_DE_PRUEBA });
    expect(panel.findAll('tbody tr')).toHaveLength(3);
  });

  it('sin choferes avisa que no hay nada para mostrar', async () => {
    const panel = await montarPanel({ 'GET /choferes': { items: [] } });
    expect(panel.text()).toContain('No hay choferes para mostrar.');
  });

  it('si el cambio falla muestra el mensaje del servidor y deja el interruptor libre', async () => {
    const panel = await montarPanel({
      'PATCH /choferes/c3/habilitacion': new ErrorApi({ estado: 404, codigo: 'NO_ENCONTRADO', mensaje: 'Chofer inexistente' }),
    });
    await interruptor(panel, 'Pedro').setValue(true);
    await vaciarPromesas();

    expect(panel.get('[role="alert"]').text()).toBe('Chofer inexistente.');
    expect(cambios()).toHaveLength(1);
    expect(interruptor(panel, 'Pedro').attributes('disabled')).toBeUndefined();
  });
});
