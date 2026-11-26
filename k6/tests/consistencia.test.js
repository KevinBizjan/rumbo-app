import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { carpetaMigraciones } from '../../services/trips/src/composicion.js';
import { sembrarChofer, sembrarOferta, sembrarViaje } from '../../services/trips/tests/ayudas.js';
import { ejecutarVerificaciones, resumirVerificaciones, VERIFICACIONES } from '../lib/consistencia.js';

let base;

before(async () => {
  base = await prepararBaseDeTest(process.env.TRIPS_TEST_DATABASE_URL, carpetaMigraciones);
});

beforeEach(() => base.query('TRUNCATE cobros, notificaciones, ofertas, viajes, choferes, idempotencia'));

after(() => base.end());

const nombresQueFallan = async () => (await ejecutarVerificaciones(base)).filter((resultado) => !resultado.ok).map((resultado) => resultado.nombre);
const nombre = (indice) => VERIFICACIONES[indice].nombre;

async function viajeAsignado() {
  const choferId = randomUUID();
  await sembrarChofer(base, { id: choferId });
  const viaje = await sembrarViaje(base, { choferId, hasta: 'en_curso' });
  return { viaje, choferId };
}

describe('verificación del dato final', () => {
  it('una base vacía y una carrera bien resuelta (un viaje con su única oferta aceptada) no tienen fallas', async () => {
    assert.deepEqual(await nombresQueFallan(), []);

    const { viaje, choferId } = await viajeAsignado();
    await sembrarOferta(base, { viajeId: viaje.id, choferId, estado: 'aceptada' });

    assert.deepEqual(await nombresQueFallan(), []);
  });

  it('detecta un viaje activo sin oferta aceptada', async () => {
    await viajeAsignado();

    assert.deepEqual(await nombresQueFallan(), [nombre(1)]);
  });

  it('detecta un viaje activo que todavía tiene una oferta abierta además de la aceptada', async () => {
    const { viaje, choferId } = await viajeAsignado();
    await sembrarOferta(base, { viajeId: viaje.id, choferId, estado: 'aceptada' });
    const otro = randomUUID();
    await sembrarChofer(base, { id: otro });
    await sembrarOferta(base, { viajeId: viaje.id, choferId: otro, estado: 'pendiente', orden: 2 });

    const fallan = await nombresQueFallan();

    assert.ok(fallan.includes(nombre(1)));
    assert.ok(fallan.includes(nombre(2)));
  });

  it('detecta un viaje con dos ofertas aceptadas, que es lo que pasaría si dos choferes ganaran la misma carrera', async () => {
    const viaje = await sembrarViaje(base);
    for (const orden of [1, 2]) {
      const choferId = randomUUID();
      await sembrarChofer(base, { id: choferId });
      await sembrarOferta(base, { viajeId: viaje.id, choferId, estado: 'aceptada', orden });
    }

    assert.ok((await nombresQueFallan()).includes(nombre(3)));
  });

  it('detecta un viaje finalizado sin cobro', async () => {
    const { viaje, choferId } = await viajeAsignado();
    await sembrarOferta(base, { viajeId: viaje.id, choferId, estado: 'aceptada' });
    await base.query("UPDATE viajes SET estado = 'finalizado' WHERE id = $1", [viaje.id]);

    assert.deepEqual(await nombresQueFallan(), [nombre(6)]);

    await base.query(
      "INSERT INTO cobros (id, viaje_id, monto_cent, estado, referencia) VALUES ($1, $2, 1000, 'aprobado', 'ref-1')",
      [randomUUID(), viaje.id],
    );
    assert.deepEqual(await nombresQueFallan(), []);
  });
});

describe('resumirVerificaciones', () => {
  it('arma una línea por comprobación, con ejemplos de los casos que fallan y un cierre claro', () => {
    const resumen = resumirVerificaciones([
      { nombre: 'una', ok: true, cantidad: 0, ejemplos: [] },
      { nombre: 'otra', ok: false, cantidad: 2, ejemplos: [{ id: 'v1' }, { id: 'v2' }] },
    ]);

    assert.equal(resumen.fallas, 1);
    assert.deepEqual(resumen.lineas, ['[ok]    una', '[falla] otra: 2 caso(s)', '          {"id":"v1"}', '          {"id":"v2"}']);
    assert.match(resumen.final, /inconsistente/);
  });

  it('sin fallas dice que el dato final es consistente', () => {
    assert.equal(resumirVerificaciones([{ nombre: 'una', ok: true, cantidad: 0, ejemplos: [] }]).final, 'El dato final en la base es consistente.');
  });
});
