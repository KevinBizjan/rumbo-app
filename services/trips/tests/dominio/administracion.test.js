import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CENTRO, CERCA, CHOFER, prepararDominio, sembrarChofer, sembrarOferta, sembrarViaje, TARIFA } from './preparar.js';

async function chofer(dominio, usuarioId, nombre, { habilitado = false } = {}) {
  const perfil = await dominio.choferes.guardarPerfil({ usuarioId, nombre, patente: 'AB123CD', modelo: 'Etios', ahora: dominio.reloj.ahora() });
  perfil.habilitado = habilitado;
  return dominio.choferes.guardar(perfil);
}

test('lista a todos los choferes por nombre y filtra por habilitación', async () => {
  const dominio = prepararDominio();
  await chofer(dominio, 'c1', 'Marta', { habilitado: true });
  await chofer(dominio, 'c2', 'Ana');
  await chofer(dominio, 'c3', 'Bruno', { habilitado: true });

  assert.deepEqual((await dominio.listarChoferes()).map((c) => c.nombre), ['Ana', 'Bruno', 'Marta']);
  assert.deepEqual((await dominio.listarChoferes({ habilitado: true })).map((c) => c.nombre), ['Bruno', 'Marta']);
  assert.deepEqual((await dominio.listarChoferes({ habilitado: false })).map((c) => c.nombre), ['Ana']);
});

test('habilitar a un chofer lo deja habilitado pero todavía no disponible', async () => {
  const dominio = prepararDominio();
  await chofer(dominio, 'c1', 'Ana');

  const habilitado = await dominio.cambiarHabilitacion({ choferId: 'c1', habilitado: true });

  assert.deepEqual([habilitado.habilitado, habilitado.disponible], [true, false]);
  assert.equal((await dominio.choferes.buscarPorId('c1')).habilitado, true);
});

test('quitarle la habilitación a un chofer disponible lo saca de las búsquedas', async () => {
  const dominio = prepararDominio();
  await chofer(dominio, 'c1', 'Ana', { habilitado: true });
  await dominio.cambiarDisponibilidad({ usuario: { id: 'c1', rol: 'chofer' }, disponible: true });

  const deshabilitado = await dominio.cambiarHabilitacion({ choferId: 'c1', habilitado: false });

  assert.deepEqual([deshabilitado.habilitado, deshabilitado.disponible], [false, false]);
  assert.deepEqual(await dominio.choferes.buscarDisponibles(['c1']), []);
});

test('cambiar la habilitación de un chofer que no existe responde NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.cambiarHabilitacion({ choferId: randomUUID(), habilitado: true }), { codigo: 'NO_ENCONTRADO' });
});

test('un chofer deshabilitado después de recibir la oferta no puede aceptarla', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio);
  const viaje = await sembrarViaje(dominio);
  await sembrarOferta(dominio, viaje, CHOFER.id);

  await dominio.cambiarHabilitacion({ choferId: CHOFER.id, habilitado: false });

  await assert.rejects(dominio.aceptarOferta({ usuario: CHOFER, viajeId: viaje.id }), { codigo: 'CHOFER_NO_HABILITADO' });
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'solicitado');
});

test('la tarifa guardada es la que usa la estimación', async () => {
  const dominio = prepararDominio();
  const antes = await dominio.estimarViaje({ origen: CENTRO, destino: CERCA });

  const guardada = await dominio.guardarTarifa({ ...TARIFA, minimaCent: antes.precioEstimadoCent + 1000 });
  const despues = await dominio.estimarViaje({ origen: CENTRO, destino: CERCA });

  assert.deepEqual(await dominio.obtenerTarifa(), guardada);
  assert.equal(despues.precioEstimadoCent, antes.precioEstimadoCent + 1000);
});

test('una tarifa con valores negativos, decimales, de otro tipo o con distancia máxima cero se rechaza y no cambia la vigente', async () => {
  const dominio = prepararDominio();
  const invalidas = [
    { baseCent: -1 },
    { porKmCent: 1.5 },
    { porMinCent: '100' },
    { minimaCent: Number.NaN },
    { minimaCent: undefined },
    { distanciaMaxM: 0 },
    { baseCent: Number.MAX_SAFE_INTEGER + 2 },
  ];

  for (const cambio of invalidas) {
    await assert.rejects(dominio.guardarTarifa({ ...TARIFA, ...cambio }), { codigo: 'VALIDACION_FALLIDA' }, JSON.stringify(cambio));
  }

  assert.deepEqual(await dominio.obtenerTarifa(), TARIFA);
});

test('una tarifa en cero es válida salvo la distancia máxima', async () => {
  const dominio = prepararDominio();

  const guardada = await dominio.guardarTarifa({ baseCent: 0, porKmCent: 0, porMinCent: 0, minimaCent: 0, distanciaMaxM: 1 });

  assert.deepEqual(guardada, { baseCent: 0, porKmCent: 0, porMinCent: 0, minimaCent: 0, distanciaMaxM: 1 });
});

test('sin tarifa cargada obtenerTarifa responde SERVICIO_NO_DISPONIBLE', async () => {
  const dominio = prepararDominio({ tarifa: null });

  await assert.rejects(dominio.obtenerTarifa(), { codigo: 'SERVICIO_NO_DISPONIBLE' });
});

test('una zona nueva se crea con su id y se lista; guardarla otra vez la reemplaza', async () => {
  const dominio = prepararDominio({ zonas: [] });
  const id = randomUUID();

  const creada = await dominio.guardarZona({ id, nombre: '  Centro  ', centro: CENTRO, radioM: 5000, activa: true });
  assert.deepEqual(creada, { id, nombre: 'Centro', centro: CENTRO, radioM: 5000, activa: true });

  await dominio.guardarZona({ id, nombre: 'Centro', centro: CERCA, radioM: 800, activa: false });

  const zonas = await dominio.listarZonas();
  assert.equal(zonas.length, 1);
  assert.deepEqual(zonas[0], { id, nombre: 'Centro', centro: CERCA, radioM: 800, activa: false });
});

test('las zonas se listan por nombre, activas e inactivas', async () => {
  const dominio = prepararDominio({ zonas: [] });
  await dominio.guardarZona({ id: 'b', nombre: 'Barrio', centro: CENTRO, radioM: 100, activa: false });
  await dominio.guardarZona({ id: 'a', nombre: 'Aeropuerto', centro: CENTRO, radioM: 100, activa: true });

  assert.deepEqual((await dominio.listarZonas()).map((zona) => zona.nombre), ['Aeropuerto', 'Barrio']);
});

test('una zona con radio cero, coordenadas fuera de rango, nombre vacío o activa que no es booleano se rechaza', async () => {
  const dominio = prepararDominio({ zonas: [] });
  const valida = { id: 'z1', nombre: 'Centro', centro: CENTRO, radioM: 100, activa: true };
  const invalidas = [
    { radioM: 0 },
    { radioM: -5 },
    { radioM: 10.5 },
    { centro: { lat: 91, lng: 0 } },
    { centro: { lat: 0, lng: -181 } },
    { centro: { lat: Number.NaN, lng: 0 } },
    { centro: null },
    { nombre: '   ' },
    { nombre: 42 },
    { activa: 'si' },
  ];

  for (const cambio of invalidas) {
    await assert.rejects(dominio.guardarZona({ ...valida, ...cambio }), { codigo: 'VALIDACION_FALLIDA' }, JSON.stringify(cambio));
  }

  assert.deepEqual(await dominio.listarZonas(), []);
});

test('al desactivar la única zona, estimar un viaje responde FUERA_DE_ZONA; al reactivarla vuelve a cotizar', async () => {
  const dominio = prepararDominio({ zonas: [] });
  const zona = { id: 'z1', nombre: 'Resistencia', centro: CENTRO, radioM: 15000, activa: true };
  await dominio.guardarZona(zona);
  await dominio.estimarViaje({ origen: CENTRO, destino: CERCA });

  await dominio.guardarZona({ ...zona, activa: false });
  await assert.rejects(dominio.estimarViaje({ origen: CENTRO, destino: CERCA }), { codigo: 'FUERA_DE_ZONA' });

  await dominio.guardarZona({ ...zona, activa: true });
  assert.ok((await dominio.estimarViaje({ origen: CENTRO, destino: CERCA })).precioEstimadoCent > 0);
});

test('achicar la zona deja afuera un origen que antes entraba, y no afecta a un viaje ya creado', async () => {
  const dominio = prepararDominio({ zonas: [] });
  const zona = { id: 'z1', nombre: 'Resistencia', centro: CENTRO, radioM: 15000, activa: true };
  await dominio.guardarZona(zona);
  const viaje = await dominio.solicitarViaje({ usuario: { id: 'p1', rol: 'pasajero' }, origen: CERCA, destino: CENTRO });

  await dominio.guardarZona({ ...zona, radioM: 500 });

  await assert.rejects(dominio.estimarViaje({ origen: CERCA, destino: CENTRO }), { codigo: 'FUERA_DE_ZONA' });
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, viaje.estado);
});
