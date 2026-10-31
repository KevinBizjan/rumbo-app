import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { rutasDeLaApp } from '@rumbo/shared/verificaciones-http.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import {
  CENTRO, CERCA, crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, TARIFA, tokenDe, ubicarChofer, USUARIOS, ZONA,
} from '../ayudas.js';
import { conectarStream } from '../ayudas-sse.js';

const { pasajeroA, choferA, choferB, operador, admin } = USUARIOS;
const USUARIO_DEL_ROL = { pasajero: pasajeroA, chofer: choferA, operador, administrador: admin };
const ROLES = Object.keys(USUARIO_DEL_ROL);
const CUERPO_VIAJE = { origen: CENTRO, destino: CERCA };
const PERFIL = { nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios' };
const ubicaciones = crearClienteUbicacionesMemoria();
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones } });
  cliente = crearCliente(trips.url);
});

after(() => trips.cerrar());

// Deja una base nueva con el chofer A y un viaje suyo en el estado pedido: el pasajero A, el chofer A y el operador
// tienen relación con él, así que cada rol permitido puede completar el pedido con éxito.
async function escenario(hasta = null) {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id });
  ubicarChofer(ubicaciones, choferA.id);
  return hasta ? sembrarViaje(trips.base, { choferId: choferA.id, hasta }) : null;
}

async function viajeBuscando() {
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
  return viaje;
}

const ENDPOINTS = [
  { nombre: 'POST /viajes/estimacion', roles: ['pasajero'], armar: async () => ({ metodo: 'POST', ruta: '/viajes/estimacion', cuerpo: CUERPO_VIAJE }) },
  { nombre: 'POST /viajes', roles: ['pasajero'], armar: async () => ({ metodo: 'POST', ruta: '/viajes', cuerpo: CUERPO_VIAJE }) },
  { nombre: 'GET /viajes', roles: ['pasajero', 'chofer'], armar: async () => ({ metodo: 'GET', ruta: '/viajes' }) },
  {
    nombre: 'POST /viajes/programados',
    roles: ['pasajero'],
    armar: async () => ({ metodo: 'POST', ruta: '/viajes/programados', cuerpo: { ...CUERPO_VIAJE, programadoPara: new Date(Date.now() + 3 * 60 * 60_000).toISOString() } }),
  },
  { nombre: 'GET /notificaciones', roles: ['pasajero', 'chofer'], armar: async () => ({ metodo: 'GET', ruta: '/notificaciones' }) },
  {
    nombre: 'GET /viajes/:id',
    roles: ['pasajero', 'chofer', 'operador'],
    armar: async () => ({ metodo: 'GET', ruta: `/viajes/${(await escenario('en_curso')).id}` }),
  },
  {
    nombre: 'POST /viajes/:id/cancelar',
    roles: ['pasajero', 'chofer', 'operador'],
    armar: async () => ({ metodo: 'POST', ruta: `/viajes/${(await escenario('asignado')).id}/cancelar`, cuerpo: { motivo: 'prueba' } }),
  },
  {
    nombre: 'POST /viajes/:id/aceptar',
    roles: ['chofer'],
    armar: async () => {
      await escenario();
      return { metodo: 'POST', ruta: `/viajes/${(await viajeBuscando()).id}/aceptar` };
    },
  },
  {
    nombre: 'POST /viajes/:id/en-camino',
    roles: ['chofer'],
    armar: async () => ({ metodo: 'POST', ruta: `/viajes/${(await escenario('asignado')).id}/en-camino` }),
  },
  {
    nombre: 'POST /viajes/:id/iniciar',
    roles: ['chofer'],
    armar: async () => ({ metodo: 'POST', ruta: `/viajes/${(await escenario('chofer_en_camino')).id}/iniciar` }),
  },
  {
    nombre: 'POST /viajes/:id/finalizar',
    roles: ['chofer'],
    armar: async () => ({ metodo: 'POST', ruta: `/viajes/${(await escenario('en_curso')).id}/finalizar` }),
  },
  {
    nombre: 'GET /viajes/:id/seguimiento',
    roles: ['pasajero', 'chofer'],
    armar: async () => ({ metodo: 'GET', ruta: `/viajes/${(await escenario('en_curso')).id}/seguimiento` }),
  },
  {
    nombre: 'GET /viajes/:id/eventos',
    roles: ['pasajero', 'chofer'],
    armar: async () => ({ metodo: 'GET', ruta: `/viajes/${(await escenario('en_curso')).id}/eventos`, esStream: true }),
  },
  {
    nombre: 'GET /choferes/yo/ofertas',
    roles: ['chofer'],
    armar: async () => {
      await escenario();
      await viajeBuscando();
      return { metodo: 'GET', ruta: '/choferes/yo/ofertas' };
    },
  },
  { nombre: 'GET /choferes/yo', roles: ['chofer'], armar: async () => { await escenario(); return { metodo: 'GET', ruta: '/choferes/yo' }; } },
  { nombre: 'PUT /choferes/yo/perfil', roles: ['chofer'], armar: async () => ({ metodo: 'PUT', ruta: '/choferes/yo/perfil', cuerpo: PERFIL }) },
  {
    nombre: 'PUT /choferes/yo/disponibilidad',
    roles: ['chofer'],
    armar: async () => ({ metodo: 'PUT', ruta: '/choferes/yo/disponibilidad', cuerpo: { disponible: true } }),
  },
  { nombre: 'GET /zonas', roles: ['pasajero', 'chofer', 'operador', 'administrador'], armar: async () => ({ metodo: 'GET', ruta: '/zonas' }) },
  {
    nombre: 'GET /choferes/cercanos',
    roles: ['pasajero'],
    armar: async () => ({ metodo: 'GET', ruta: `/choferes/cercanos?lat=${CENTRO.lat}&lng=${CENTRO.lng}` }),
  },
  { nombre: 'GET /choferes', roles: ['administrador'], armar: async () => ({ metodo: 'GET', ruta: '/choferes' }) },
  {
    nombre: 'PATCH /choferes/:id/habilitacion',
    roles: ['administrador'],
    armar: async () => ({ metodo: 'PATCH', ruta: `/choferes/${choferB.id}/habilitacion`, cuerpo: { habilitado: true } }),
  },
  { nombre: 'GET /admin/tarifa', roles: ['administrador'], armar: async () => ({ metodo: 'GET', ruta: '/admin/tarifa' }) },
  { nombre: 'PUT /admin/tarifa', roles: ['administrador'], armar: async () => ({ metodo: 'PUT', ruta: '/admin/tarifa', cuerpo: TARIFA }) },
  { nombre: 'GET /admin/zonas', roles: ['administrador'], armar: async () => ({ metodo: 'GET', ruta: '/admin/zonas' }) },
  {
    nombre: 'PUT /admin/zonas/:id',
    roles: ['administrador'],
    armar: async () => ({
      metodo: 'PUT', ruta: `/admin/zonas/${ZONA.id}`, cuerpo: { nombre: ZONA.nombre, centro: ZONA.centro, radioM: ZONA.radioM, activa: true },
    }),
  },
  { nombre: 'GET /operador/viajes', roles: ['operador'], armar: async () => ({ metodo: 'GET', ruta: '/operador/viajes' }) },
];

async function enviar(pedido, token) {
  if (pedido.esStream) {
    const stream = await conectarStream(trips.url, pedido.ruta, token);
    const respuesta = { estado: stream.estado, cuerpo: stream.estado >= 400 ? await stream.cuerpo() : null };
    await stream.cerrar();
    return respuesta;
  }
  return cliente.pedir(pedido.metodo, pedido.ruta, { token, cuerpo: pedido.cuerpo });
}

for (const endpoint of ENDPOINTS) {
  test(`${endpoint.nombre}: los roles ${endpoint.roles.join(', ')} pasan (2xx) y los demás reciben 403`, async () => {
    for (const rol of ROLES) {
      const pedido = await endpoint.armar();
      const respuesta = await enviar(pedido, tokenDe(USUARIO_DEL_ROL[rol]));

      if (endpoint.roles.includes(rol)) {
        assert.ok(respuesta.estado >= 200 && respuesta.estado < 300, `${rol} debería poder y recibió ${respuesta.estado} ${JSON.stringify(respuesta.cuerpo)}`);
      } else {
        assert.equal(respuesta.estado, 403, `${rol} no debería poder`);
        assert.equal(respuesta.cuerpo.error.codigo, 'PROHIBIDO', rol);
      }
    }
  });
}

test('toda ruta exige autenticación: sin token es 401 y no se ejecuta nada', async () => {
  for (const endpoint of ENDPOINTS) {
    const pedido = await endpoint.armar();
    const respuesta = await enviar(pedido, '');
    assert.equal(respuesta.estado, 401, endpoint.nombre);
  }
  const { rows: [{ cantidad }] } = await trips.base.query('SELECT count(*)::int AS cantidad FROM cobros');
  assert.equal(cantidad, 0);
});

// Se lee de la app real: una ruta nueva sin su fila en la matriz hace fallar este test.
test('la matriz cubre cada ruta de negocio que expone la app, sin sobrar ni faltar ninguna', () => {
  const operativas = ['GET /health', 'GET /ready', 'GET /metricas'];
  const expuestas = rutasDeLaApp(trips.app.router.stack).filter((ruta) => !operativas.includes(ruta));

  assert.deepEqual(ENDPOINTS.map((endpoint) => endpoint.nombre).sort(), expuestas.sort());
});
