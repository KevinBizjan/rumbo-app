import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { crearCliente, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, choferA } = USUARIOS;
const DETALLE_INTERNO = 'detalle-interno-que-el-cliente-no-debe-ver';
let trips;
let cliente;

before(async () => {
  const ubicaciones = {
    obtenerPosicion: async () => { throw new Error(DETALLE_INTERNO); },
    buscarCandidatos: async () => [],
    obtenerRecorrido: async () => null,
  };
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

after(() => trips.cerrar());

test('pedidos con token, rechazos y una falla interna no dejan en el log tokens ni claves, y la falla se halla por su idCorrelacion', async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const token = tokenDe(pasajeroA);

  await cliente.pedir('GET', '/viajes', { token });
  await cliente.pedir('GET', '/viajes', { token: `${token}corrupto` });
  await cliente.pedir('POST', '/viajes', { token, cuerpo: { origen: 'texto', extra: 1 } });
  await cliente.pedir('GET', '/viajes/no-es-uuid', { token });
  await fetch(`${trips.url}/metricas`, { headers: { 'X-Internal-Key': 'intento-con-clave-equivocada' } });
  const falla = await cliente.pedir('GET', `/viajes/${viaje.id}/seguimiento`, { token });

  assert.equal(falla.estado, 500);
  assert.ok(!falla.texto.includes(DETALLE_INTERNO));
  const texto = trips.lineasDeLog.join('\n');
  const secretos = {
    'token de sesión': token,
    'secreto del JWT': process.env.JWT_SECRET,
    'clave interna': trips.config.claveInterna,
    'clave interna equivocada': 'intento-con-clave-equivocada',
  };
  for (const [nombre, secreto] of Object.entries(secretos)) assert.ok(!texto.includes(secreto), `el log contiene ${nombre}`);
  const lineasDelError = trips.lineasDeLog.map((linea) => JSON.parse(linea)).filter((linea) => linea.idPedido === falla.cuerpo.error.idCorrelacion);
  assert.ok(lineasDelError.some((linea) => linea.nivel === 'error' && JSON.stringify(linea).includes(DETALLE_INTERNO)));
});
