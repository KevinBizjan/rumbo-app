import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { cargasDeContaminacion, rutasDeLaApp } from '@rumbo/shared/verificaciones-http.js';
import { crearCliente, levantarTrips, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, choferA, operador, admin } = USUARIOS;
const USUARIO_DEL_ROL = { pasajero: pasajeroA, chofer: choferA, operador, administrador: admin };
const ID = randomUUID();

const RUTAS_QUE_MODIFICAN = [
  { ruta: 'POST /viajes/estimacion', rol: 'pasajero' },
  { ruta: 'POST /viajes', rol: 'pasajero' },
  { ruta: 'POST /viajes/programados', rol: 'pasajero' },
  { ruta: 'POST /viajes/:id/cancelar', rol: 'pasajero' },
  { ruta: 'POST /viajes/:id/aceptar', rol: 'chofer' },
  { ruta: 'POST /viajes/:id/en-camino', rol: 'chofer' },
  { ruta: 'POST /viajes/:id/iniciar', rol: 'chofer' },
  { ruta: 'POST /viajes/:id/finalizar', rol: 'chofer' },
  { ruta: 'PUT /choferes/yo/perfil', rol: 'chofer' },
  { ruta: 'PUT /choferes/yo/disponibilidad', rol: 'chofer' },
  { ruta: 'PATCH /choferes/:id/habilitacion', rol: 'administrador' },
  { ruta: 'PUT /admin/tarifa', rol: 'administrador' },
  { ruta: 'PUT /admin/zonas/:id', rol: 'administrador' },
];
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

after(() => trips.cerrar());

for (const { ruta, rol } of RUTAS_QUE_MODIFICAN) {
  const [metodo, patron] = ruta.split(' ');
  for (const carga of cargasDeContaminacion) {
    test(`${ruta} rechaza ${carga.nombre} con 400 y no toca Object.prototype`, async () => {
      const respuesta = await cliente.pedir(metodo, patron.replaceAll(':id', ID), { token: tokenDe(USUARIO_DEL_ROL[rol]), cuerpo: carga.cuerpo });

      assert.equal(respuesta.estado, 400);
      assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
      assert.equal(({}).esAdmin, undefined);
      assert.equal(Object.prototype.esAdmin, undefined);
    });
  }
}

test('la lista cubre cada ruta que modifica datos y expone la app', () => {
  const modifican = rutasDeLaApp(trips.app.router.stack).filter((ruta) => !ruta.startsWith('GET '));

  assert.deepEqual(RUTAS_QUE_MODIFICAN.map(({ ruta }) => ruta).sort(), modifican.sort());
});
