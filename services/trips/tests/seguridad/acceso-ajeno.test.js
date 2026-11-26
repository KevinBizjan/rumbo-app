import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const choferOfertado = { id: '00000000-0000-4000-8000-000000000023', rol: 'chofer' };
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;
let viaje;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

// Un viaje en curso del pasajero A con el chofer A, más un chofer que solo tiene una oferta vigente sobre él.
beforeEach(async () => {
  await trips.reiniciar();
  for (const chofer of [choferA, choferB, choferOfertado]) await sembrarChofer(trips.base, { id: chofer.id });
  viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferOfertado.id });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

const TODOS_LOS_ROLES_DE_VIAJE = ['pasajero', 'chofer', 'operador'];
const SOLO_PARTICIPANTES = ['pasajero', 'chofer'];

// Una fila por endpoint con :id. `ofertadoVe` y `ofertadoEsLegitimo` marcan los dos casos en que el chofer con oferta sí puede.
const ENDPOINTS = [
  { nombre: 'GET /viajes/:id', metodo: 'GET', ruta: (id) => `/viajes/${id}`, roles: TODOS_LOS_ROLES_DE_VIAJE, ofertadoVe: true },
  { nombre: 'POST /viajes/:id/cancelar', metodo: 'POST', ruta: (id) => `/viajes/${id}/cancelar`, cuerpo: { motivo: 'prueba' }, roles: TODOS_LOS_ROLES_DE_VIAJE },
  { nombre: 'POST /viajes/:id/aceptar', metodo: 'POST', ruta: (id) => `/viajes/${id}/aceptar`, roles: ['chofer'], ofertadoEsLegitimo: true },
  { nombre: 'POST /viajes/:id/en-camino', metodo: 'POST', ruta: (id) => `/viajes/${id}/en-camino`, roles: ['chofer'] },
  { nombre: 'POST /viajes/:id/iniciar', metodo: 'POST', ruta: (id) => `/viajes/${id}/iniciar`, roles: ['chofer'] },
  { nombre: 'POST /viajes/:id/finalizar', metodo: 'POST', ruta: (id) => `/viajes/${id}/finalizar`, roles: ['chofer'] },
  { nombre: 'GET /viajes/:id/seguimiento', metodo: 'GET', ruta: (id) => `/viajes/${id}/seguimiento`, roles: SOLO_PARTICIPANTES },
  { nombre: 'GET /viajes/:id/eventos', metodo: 'GET', ruta: (id) => `/viajes/${id}/eventos`, roles: SOLO_PARTICIPANTES },
];

const AJENOS = [
  { nombre: 'pasajero B', usuario: pasajeroB },
  { nombre: 'chofer no asignado', usuario: choferB },
  { nombre: 'chofer solo ofertado', usuario: choferOfertado },
  { nombre: 'operador', usuario: operador },
  { nombre: 'administrador', usuario: admin },
];

async function fotografia() {
  const consulta = async (sql) => (await trips.base.query(sql)).rows;
  return {
    viajes: await consulta('SELECT id, estado, chofer_id, version, motivo_cancelacion, precio_final_cent FROM viajes ORDER BY id'),
    ofertas: await consulta('SELECT viaje_id, chofer_id, estado FROM ofertas ORDER BY viaje_id, chofer_id'),
    cobros: await consulta('SELECT id FROM cobros'),
    notificaciones: await consulta('SELECT id FROM notificaciones'),
  };
}

function pedir(endpoint, usuario, id) {
  return cliente.pedir(endpoint.metodo, endpoint.ruta(id), { token: tokenDe(usuario), cuerpo: endpoint.cuerpo });
}

describe('un recurso ajeno responde 404 y un rol sin permiso responde 403', () => {
  for (const endpoint of ENDPOINTS) {
    test(endpoint.nombre, async () => {
      const antes = await fotografia();

      for (const { nombre, usuario } of AJENOS) {
        const etiqueta = `${nombre} en ${endpoint.nombre}`;
        const permitido = endpoint.roles.includes(usuario.rol);
        // No se envían los pedidos legítimos (cambiarían el viaje): el operador actúa sobre cualquier viaje y
        // aceptar es justo lo que puede hacer el chofer con oferta. Esos permisos se prueban en la matriz de roles.
        if (permitido && (usuario.rol === 'operador' || (usuario === choferOfertado && endpoint.ofertadoEsLegitimo))) continue;
        const respuesta = await pedir(endpoint, usuario, viaje.id);

        if (!permitido) {
          assert.equal(respuesta.estado, 403, etiqueta);
          assert.equal(respuesta.cuerpo.error.codigo, 'PROHIBIDO', etiqueta);
        } else if (usuario === choferOfertado && endpoint.ofertadoVe) {
          assert.equal(respuesta.estado, 200, etiqueta);
          assert.equal(respuesta.cuerpo.id, viaje.id);
          assert.equal('pasajeroId' in respuesta.cuerpo, false, 'el chofer con oferta no ve al pasajero');
        } else {
          assert.equal(respuesta.estado, 404, etiqueta);
          assert.equal(respuesta.cuerpo.error.codigo, 'NO_ENCONTRADO', etiqueta);
          const inexistente = await pedir(endpoint, usuario, randomUUID());
          assert.deepEqual(
            [respuesta.estado, respuesta.cuerpo.error.codigo, respuesta.cuerpo.error.mensaje],
            [inexistente.estado, inexistente.cuerpo.error.codigo, inexistente.cuerpo.error.mensaje],
            `${etiqueta}: lo ajeno no se distingue de lo que no existe`,
          );
        }
      }

      assert.deepEqual(await fotografia(), antes, 'ningún intento ajeno cambió nada');
    });
  }
});

test('un chofer que no es el de la oferta no la puede aceptar aunque conozca el id del viaje', async () => {
  const buscando = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id });
  await sembrarOferta(trips.base, { viajeId: buscando.id, choferId: choferOfertado.id });
  const antes = await fotografia();

  const intruso = await cliente.pedir('POST', `/viajes/${buscando.id}/aceptar`, { token: tokenDe(choferB) });
  const inexistente = await cliente.pedir('POST', `/viajes/${randomUUID()}/aceptar`, { token: tokenDe(choferB) });

  assert.deepEqual([intruso.estado, intruso.cuerpo.error.codigo], [404, 'NO_ENCONTRADO']);
  assert.deepEqual(intruso.cuerpo.error.mensaje, inexistente.cuerpo.error.mensaje);
  assert.deepEqual(await fotografia(), antes);
});

test('el mismo id en el token con otro rol no abre el viaje: el rol decide qué relación se comprueba', async () => {
  const comoPasajero = { id: choferA.id, rol: 'pasajero' };
  const comoChofer = { id: viaje.pasajeroId, rol: 'chofer' };

  for (const usuario of [comoPasajero, comoChofer]) {
    for (const ruta of [`/viajes/${viaje.id}`, `/viajes/${viaje.id}/seguimiento`, `/viajes/${viaje.id}/eventos`]) {
      const respuesta = await cliente.pedir('GET', ruta, { token: tokenDe(usuario) });
      assert.equal(respuesta.estado, 404, `${usuario.rol} ${ruta}`);
    }
  }
});

test('los endpoints de administración con :id son solo del administrador y no se alcanzan con otro rol', async () => {
  const otras = [
    ['PATCH', `/choferes/${choferB.id}/habilitacion`, { habilitado: false }],
    ['PUT', `/admin/zonas/${randomUUID()}`, { nombre: 'Intrusa', centro: { lat: 0, lng: 0 }, radioM: 10, activa: true }],
  ];
  const antes = await fotografia();

  for (const usuario of [pasajeroB, choferB, choferOfertado, operador]) {
    for (const [metodo, ruta, cuerpo] of otras) {
      const respuesta = await cliente.pedir(metodo, ruta, { token: tokenDe(usuario), cuerpo });
      assert.equal(respuesta.estado, 403, `${usuario.rol} ${metodo} ${ruta}`);
    }
  }

  assert.deepEqual(await fotografia(), antes);
  const zonas = await trips.base.query('SELECT count(*)::int AS cantidad FROM zonas');
  assert.equal(zonas.rows[0].cantidad, 1);
});
