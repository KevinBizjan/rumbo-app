import { PROGRAMADO, USUARIOS, VIAJE } from '../datos.js';
import { listarViajes } from '../apoyo/api.js';
import { expect, test } from '../apoyo/fixtures.js';
import { elegirTrayecto } from '../apoyo/mapa.js';

const MINUTO_MS = 60_000;

// El campo de fecha y hora del navegador pide "AAAA-MM-DDTHH:mm" en hora local.
function fechaLocalEnMinutos(minutos) {
  const fecha = new Date(Date.now() + minutos * MINUTO_MS);
  const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * MINUTO_MS);
  return local.toISOString().slice(0, 16);
}

async function prepararAgenda(pagina, minutosDeAnticipacion) {
  await pagina.goto(USUARIOS.pasajero.ruta);
  await pagina.getByRole('tab', { name: 'Agendar' }).click();
  await elegirTrayecto(pagina, VIAJE);
  await pagina.getByLabel('Fecha y hora del viaje').fill(fechaLocalEnMinutos(minutosDeAnticipacion));
  await expect(pagina.getByRole('button', { name: /^Agendar viaje · / })).toBeEnabled();
}

test('el pasajero agenda un viaje con anticipación suficiente y lo ve en su historial', async ({ abrirComo }) => {
  const pagina = await abrirComo(USUARIOS.pasajero);

  await test.step('Elige el trayecto y una fecha con la anticipación mínima', async () => {
    await prepararAgenda(pagina, PROGRAMADO.minutosDeAnticipacion);
  });

  await test.step('Toca "Agendar viaje" y ve la confirmación', async () => {
    await pagina.getByRole('button', { name: /^Agendar viaje/ }).click();
    await expect(pagina.getByRole('status')).toContainText('Viaje agendado');
  });

  await test.step('Entra a "Mis viajes", pestaña "Agendados", y ve el viaje programado', async () => {
    await pagina.getByRole('link', { name: 'Ver mis viajes' }).click();
    await pagina.getByRole('tab', { name: 'Agendados' }).click();
    await expect(pagina.getByText('Programado', { exact: true })).toHaveCount(1);
    await expect(pagina.getByText(/^Para el /)).toBeVisible();
  });

  await test.step('El servidor lo guardó como programado', async () => {
    expect(await listarViajes(USUARIOS.pasajero, '?estado=programado')).toHaveLength(1);
  });
});

test('con menos anticipación que la mínima el servidor rechaza el viaje agendado', async ({ abrirComo }) => {
  const pagina = await abrirComo(USUARIOS.pasajero);

  await test.step('Elige el trayecto y una fecha demasiado cercana', async () => {
    await prepararAgenda(pagina, PROGRAMADO.minutosInsuficientes);
  });

  await test.step('Toca "Agendar viaje" y ve el mensaje de rechazo', async () => {
    await pagina.getByRole('button', { name: /^Agendar viaje/ }).click();
    await expect(pagina.getByRole('alert')).toContainText('minutos de anticipación');
  });

  await test.step('No quedó ningún viaje programado', async () => {
    expect(await listarViajes(USUARIOS.pasajero, '?estado=programado')).toHaveLength(0);
  });
});
