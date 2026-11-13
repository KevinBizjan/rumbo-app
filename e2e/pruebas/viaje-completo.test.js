import { ESPERAS, USUARIOS, VIAJE } from '../datos.js';
import { listarViajes, precioEnPantalla } from '../apoyo/api.js';
import { expect, test } from '../apoyo/fixtures.js';
import { elegirTrayecto } from '../apoyo/mapa.js';

const chofer = USUARIOS.choferes[0];

test('un viaje completo, del pedido al cobro, con el pasajero y el chofer a la vez', async ({ abrirComo }) => {
  const paginaChofer = await abrirComo(chofer);
  const paginaPasajero = await abrirComo(USUARIOS.pasajero);
  const estado = (texto) => paginaPasajero.getByText(texto, { exact: true });

  await test.step('El chofer abre su panel y se pone disponible', async () => {
    await paginaChofer.goto(chofer.ruta);
    await expect(paginaChofer.getByRole('heading', { name: chofer.titulo })).toBeVisible();
    await paginaChofer.getByRole('checkbox', { name: 'Disponible para recibir viajes' }).click();
    await expect(paginaChofer.getByText('Esperando viajes cerca tuyo…')).toBeVisible();
  });

  await test.step('El pasajero elige el origen y el destino en el mapa y ve el precio estimado', async () => {
    await paginaPasajero.goto(USUARIOS.pasajero.ruta);
    await expect(paginaPasajero.getByRole('heading', { name: USUARIOS.pasajero.titulo })).toBeVisible();
    await elegirTrayecto(paginaPasajero, VIAJE);
    await expect(paginaPasajero.getByText(/chofer(es)? disponibles? cerca/)).toBeVisible();
    await expect(paginaPasajero.getByRole('button', { name: /^Pedir viaje · / })).toBeEnabled();
  });

  await test.step('El pasajero pide el viaje y ve que lo están buscando, en vivo', async () => {
    await paginaPasajero.getByRole('button', { name: /^Pedir viaje/ }).click();
    await expect(estado('Buscando chofer')).toBeVisible();
    await expect(paginaPasajero.getByText('En vivo', { exact: true })).toBeVisible();
  });

  await test.step('El chofer ve la oferta y la acepta; el pasajero ve a su chofer', async () => {
    const aceptar = paginaChofer.getByRole('button', { name: 'Aceptar viaje' });
    await expect(aceptar).toBeVisible({ timeout: ESPERAS.ofertaMs });
    await aceptar.click();
    await expect(paginaChofer.getByRole('heading', { name: 'Viaje en curso' })).toBeVisible();
    await expect(estado('Chofer asignado')).toBeVisible();
    await expect(paginaPasajero.getByText(chofer.vehiculo)).toBeVisible();
  });

  await test.step('El chofer avisa que va en camino; el pasajero lo ve', async () => {
    await paginaChofer.getByRole('button', { name: 'Voy en camino' }).click();
    await expect(estado('Chofer en camino')).toBeVisible();
  });

  await test.step('El chofer inicia el viaje; el pasajero lo ve', async () => {
    await paginaChofer.getByRole('button', { name: 'Iniciar viaje' }).click();
    await expect(estado('En viaje')).toBeVisible();
  });

  await test.step('El chofer finaliza el viaje; los dos ven el comprobante con el pago aprobado y el pasajero el precio final', async () => {
    await paginaChofer.getByRole('button', { name: 'Finalizar viaje' }).click();
    await expect(paginaChofer.getByRole('region', { name: 'Comprobante del viaje' }).getByText('Cobro aprobado')).toBeVisible();
    await expect(estado('Finalizado')).toBeVisible();
    await expect(paginaPasajero.getByRole('region', { name: 'Comprobante del viaje' }).getByText('Pago aprobado')).toBeVisible();
    const [ultimoViaje] = await listarViajes(USUARIOS.pasajero, '?limite=1');
    await expect(estado(precioEnPantalla(ultimoViaje.precioFinalCent))).toBeVisible();
    await expect(paginaPasajero.getByRole('button', { name: 'Pedir otro viaje' })).toBeVisible();
  });
});
