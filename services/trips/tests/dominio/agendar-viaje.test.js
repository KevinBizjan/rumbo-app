import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import { CENTRO, CERCA, LEJOS, PASAJERO, PROGRAMACION, prepararDominio, TARIFA } from './preparar.js';

const UN_MINUTO = 60_000;
const en = (dominio, minutos) => new Date(dominio.reloj.ahora().getTime() + minutos * UN_MINUTO);

test('agendar guarda un viaje programado del pasajero con el precio estimado y la hora de inicio de búsqueda', async () => {
  const dominio = prepararDominio();
  const programadoPara = en(dominio, 180);

  const viaje = await dominio.agendarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA, programadoPara });

  assert.equal(viaje.estado, 'programado');
  assert.equal(viaje.pasajeroId, PASAJERO.id);
  assert.equal(viaje.programadoPara.getTime(), programadoPara.getTime());
  assert.equal(viaje.busquedaDesde.getTime(), en(dominio, 180 - PROGRAMACION.antelacionMin).getTime());
  assert.equal(viaje.precioEstimadoCent, (await dominio.estimarViaje({ origen: CENTRO, destino: CERCA })).precioEstimadoCent);
  assert.deepEqual(await dominio.viajes.buscarPorId(viaje.id), viaje);
});

test('agendar no ofrece el viaje a nadie todavía: las ofertas las crea la búsqueda a su hora', async () => {
  const dominio = prepararDominio();

  const viaje = await dominio.agendarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA, programadoPara: en(dominio, 180) });

  assert.deepEqual(await dominio.ofertas.listarDelViaje(viaje.id), []);
});

test('una fecha demasiado cercana, demasiado lejana o inválida responde PROGRAMACION_INVALIDA y no guarda nada', async () => {
  const dominio = prepararDominio();
  const fechas = [en(dominio, PROGRAMACION.minAnticipacionMin - 1), en(dominio, -5), en(dominio, 31 * 24 * 60), new Date('x')];

  for (const programadoPara of fechas) {
    await assert.rejects(
      dominio.agendarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA, programadoPara }),
      { codigo: 'PROGRAMACION_INVALIDA' },
      String(programadoPara),
    );
  }
  assert.equal(dominio.tablas.viajes.size, 0);
});

test('aplica las mismas validaciones que la estimación: zona, origen distinto del destino y distancia máxima', async () => {
  const intentos = [
    [{ ruta: crearRutaFija() }, LEJOS, CENTRO, 'FUERA_DE_ZONA'],
    [{ ruta: crearRutaFija({ distanciaM: 0, duracionS: 0 }) }, CENTRO, CENTRO, 'ORIGEN_IGUAL_DESTINO'],
    [{ ruta: crearRutaFija({ distanciaM: TARIFA.distanciaMaxM + 1, duracionS: 6000 }) }, CENTRO, CERCA, 'VIAJE_EXCEDE_MAXIMO'],
  ];

  for (const [opciones, origen, destino, codigo] of intentos) {
    const dominio = prepararDominio(opciones);
    await assert.rejects(
      dominio.agendarViaje({ usuario: PASAJERO, origen, destino, programadoPara: en(dominio, 180) }),
      { codigo },
    );
    assert.equal(dominio.tablas.viajes.size, 0, codigo);
  }
});

test('con el origen fuera de toda zona activa no se agenda aunque la fecha sea válida', async () => {
  const dominio = prepararDominio({ zonas: [] });

  await assert.rejects(
    dominio.agendarViaje({ usuario: PASAJERO, origen: CENTRO, destino: CERCA, programadoPara: en(dominio, 180) }),
    { codigo: 'FUERA_DE_ZONA' },
  );
});
