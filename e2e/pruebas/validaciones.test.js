import { ORIGEN_FUERA_DE_ZONA, USUARIOS, VIAJE } from '../datos.js';
import { llamar, pedirViaje, sesionDe, verViaje } from '../apoyo/api.js';
import { expect, test } from '../apoyo/fixtures.js';
import { elegirPunto, elegirTrayecto } from '../apoyo/mapa.js';

test('un origen fuera de la zona de servicio no deja pedir el viaje', async ({ abrirComo }) => {
  const pagina = await abrirComo(USUARIOS.pasajero);

  await test.step('El pasajero abre el mapa', async () => {
    await pagina.goto(USUARIOS.pasajero.ruta);
    await expect(pagina.getByRole('heading', { name: USUARIOS.pasajero.titulo })).toBeVisible();
  });

  await test.step('Elige un destino y un origen que queda afuera de la zona', async () => {
    await elegirPunto(pagina, 'Destino', VIAJE.destino);
    await elegirPunto(pagina, 'Origen', ORIGEN_FUERA_DE_ZONA);
  });

  await test.step('Ve el aviso y el botón de pedir queda deshabilitado', async () => {
    await expect(pagina.getByText('Ese punto está fuera de la zona de servicio.')).toBeVisible();
    await expect(pagina.getByRole('button', { name: /^Pedir viaje/ })).toBeDisabled();
  });
});

test('sin choferes cerca el botón de pedir viaje queda deshabilitado', async ({ abrirComo }) => {
  const pagina = await abrirComo(USUARIOS.pasajero);

  await test.step('Con todos los choferes desconectados, el pasajero abre el mapa y elige el trayecto', async () => {
    await pagina.goto(USUARIOS.pasajero.ruta);
    await elegirTrayecto(pagina, VIAJE);
  });

  await test.step('Ve que no hay choferes cerca y no puede pedir el viaje', async () => {
    await expect(pagina.getByText('No hay choferes disponibles cerca ahora. Probá en un momento.')).toBeVisible();
    await expect(pagina.getByRole('button', { name: /^Pedir viaje/ })).toBeDisabled();
  });
});

test('un viaje ajeno responde 404 y no aparece en el historial de otro pasajero', async ({ abrirComo }) => {
  const viaje = await pedirViaje(USUARIOS.pasajero);

  await test.step('El otro pasajero consulta ese viaje por la API: recibe 404', async () => {
    const respuesta = await verViaje(USUARIOS.otroPasajero, viaje.id);
    expect(respuesta.estado).toBe(404);
    expect(respuesta.cuerpo.error.codigo).toBe('NO_ENCONTRADO');
  });

  await test.step('Un chofer al que no se le ofreció el viaje también recibe 404; el operador sí lo ve', async () => {
    expect((await verViaje(USUARIOS.choferes[1], viaje.id)).estado).toBe(404);
    expect((await verViaje(USUARIOS.operador, viaje.id)).estado).toBe(200);
  });

  await test.step('El otro pasajero abre "Mis viajes" y no ve el viaje ajeno', async () => {
    const pagina = await abrirComo(USUARIOS.otroPasajero);
    await pagina.goto('/mis-viajes');
    await expect(pagina.getByRole('heading', { name: 'Mis viajes' })).toBeVisible();
    await expect(pagina.getByText(viaje.id.slice(0, 8))).toHaveCount(0);
  });
});

test('un pasajero no puede usar las rutas del operador', async ({ abrirComo }) => {
  const pagina = await abrirComo(USUARIOS.pasajero);

  await test.step('El pasajero escribe la dirección del panel del operador: vuelve al inicio', async () => {
    await pagina.goto(USUARIOS.operador.ruta);
    await expect(pagina).toHaveURL(/\/$/);
    await expect(pagina.getByRole('heading', { name: USUARIOS.operador.titulo })).toHaveCount(0);
  });

  await test.step('Aunque llame a la API del operador con su token, el servidor responde 403', async () => {
    const { token } = await sesionDe(USUARIOS.pasajero);
    const respuesta = await llamar('trips', 'GET', '/operador/viajes', { token });
    expect(respuesta.estado).toBe(403);
    expect(respuesta.cuerpo.error.codigo).toBe('PROHIBIDO');
  });
});
