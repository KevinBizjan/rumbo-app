import { beforeEach, describe, expect, it } from 'vitest';
import { guardarSesion } from '../src/lib/sesion.js';
import { router } from '../src/router.js';

const RUTAS_POR_ROL = [
  ['/pasajero', 'pasajero'],
  ['/mis-viajes', 'pasajero'],
  ['/chofer', 'chofer'],
  ['/operador', 'operador'],
  ['/admin', 'administrador'],
];
const ROLES = ['pasajero', 'chofer', 'operador', 'administrador'];
const RUTAS_PUBLICAS = ['/', '/observabilidad', '/mediciones', '/escenario'];

const entrarComo = (rol, expiraEn = '2999-01-01T00:00:00.000Z') => guardarSesion({
  token: 'token-de-prueba', expiraEn, usuario: { id: 'u1', nombre: 'Ana', rol },
});

async function navegarA(ruta) {
  await router.push(ruta);
  return router.currentRoute.value.fullPath;
}

describe('router: guardas por rol', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await router.replace('/mediciones');
  });

  it.each(RUTAS_POR_ROL)('sin sesión, %s manda a la pantalla de inicio', async (ruta) => {
    expect(await navegarA(ruta)).toBe('/');
  });

  it.each(RUTAS_POR_ROL)('con el rol correcto, %s deja pasar a %s', async (ruta, rol) => {
    entrarComo(rol);
    expect(await navegarA(ruta)).toBe(ruta);
  });

  describe.each(RUTAS_POR_ROL)('%s', (ruta, rolCorrecto) => {
    it.each(ROLES.filter((rol) => rol !== rolCorrecto))('manda a "/" a un usuario con rol %s', async (rolEquivocado) => {
      entrarComo(rolEquivocado);
      expect(await navegarA(ruta)).toBe('/');
    });
  });

  it('una sesión vencida cuenta como no tener sesión', async () => {
    entrarComo('administrador', '2000-01-01T00:00:00.000Z');
    expect(await navegarA('/admin')).toBe('/');
    expect(sessionStorage.getItem('rumbo.sesion')).toBeNull();
  });

  it.each(RUTAS_PUBLICAS)('la ruta %s no pide sesión', async (ruta) => {
    expect(await navegarA(ruta)).toBe(ruta);
  });

  it('una ruta que no existe vuelve al inicio', async () => {
    expect(await navegarA('/no/existe')).toBe('/');
  });
});
