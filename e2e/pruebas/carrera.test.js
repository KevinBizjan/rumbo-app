import { CARRERA, ESPERAS, USUARIOS } from '../datos.js';
import { dejarChoferListo, pedirViaje, sesionDe, verViaje } from '../apoyo/api.js';
import { expect, test } from '../apoyo/fixtures.js';

const MENSAJE_DEL_PERDEDOR = /ya no está disponible|oferta pendiente/;

test('varios choferes aceptan a la vez el mismo viaje y gana uno solo', async ({ abrirComo }) => {
  const compiten = USUARIOS.choferes.slice(0, CARRERA.choferesQueCompiten);
  const paneles = [];
  const botonAceptar = (pagina) => pagina.getByRole('button', { name: 'Aceptar viaje' });
  const tituloDelViaje = (pagina) => pagina.getByRole('heading', { name: 'Viaje en curso' });

  await test.step('Los choferes quedan disponibles y abren su panel', async () => {
    for (const chofer of compiten) {
      await dejarChoferListo(chofer);
      const pagina = await abrirComo(chofer);
      await pagina.goto(chofer.ruta);
      await expect(pagina.getByRole('checkbox', { name: 'Disponible para recibir viajes' })).toBeChecked();
      paneles.push(pagina);
    }
  });

  const viaje = await pedirViaje(USUARIOS.pasajero);

  await test.step('Un pasajero pide un viaje y todos los choferes reciben la oferta', async () => {
    for (const pagina of paneles) await expect(botonAceptar(pagina)).toBeVisible({ timeout: ESPERAS.ofertaMs });
  });

  await test.step('Todos tocan "Aceptar viaje" al mismo tiempo', async () => {
    await Promise.all(paneles.map((pagina) => botonAceptar(pagina).click()));
  });

  const ganador = await test.step('Una sola pantalla pasa a "Viaje en curso"', async () => {
    await expect.poll(async () => {
      const resultados = await Promise.all(paneles.map((pagina) => tituloDelViaje(pagina).isVisible()));
      return resultados.filter(Boolean).length;
    }).toBe(1);
    const resultados = await Promise.all(paneles.map((pagina) => tituloDelViaje(pagina).isVisible()));
    return resultados.indexOf(true);
  });

  await test.step('Las demás pantallas muestran el error de que el viaje ya fue tomado', async () => {
    for (const [indice, pagina] of paneles.entries()) {
      if (indice !== ganador) await expect(pagina.getByRole('alert')).toContainText(MENSAJE_DEL_PERDEDOR);
    }
  });

  await test.step('En el servidor el viaje quedó asignado al chofer que ganó, y a nadie más', async () => {
    const { cuerpo } = await verViaje(USUARIOS.operador, viaje.id);
    expect(cuerpo.estado).toBe('asignado');
    expect(cuerpo.choferId).toBe((await sesionDe(compiten[ganador])).usuario.id);
  });
});
