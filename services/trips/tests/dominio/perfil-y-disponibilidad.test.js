import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHOFER, prepararDominio, sembrarChofer } from './preparar.js';

const PERFIL = { nombre: 'Ana Pérez', patente: 'AB123CD', modelo: 'Toyota Etios' };

test('el primer perfil crea al chofer sin habilitar y sin disponibilidad', async () => {
  const dominio = prepararDominio();

  const chofer = await dominio.guardarPerfilChofer({ usuario: CHOFER, ...PERFIL });

  assert.equal(chofer.usuarioId, CHOFER.id);
  assert.deepEqual([chofer.nombre, chofer.patente, chofer.modelo], [PERFIL.nombre, PERFIL.patente, PERFIL.modelo]);
  assert.equal(chofer.habilitado, false);
  assert.equal(chofer.disponible, false);
});

test('actualizar el perfil conserva la habilitación y la disponibilidad', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio);
  await dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: true });

  const chofer = await dominio.guardarPerfilChofer({ usuario: CHOFER, ...PERFIL, patente: 'ZZ999ZZ' });

  assert.equal(chofer.patente, 'ZZ999ZZ');
  assert.equal(chofer.habilitado, true);
  assert.equal(chofer.disponible, true);
});

test('el perfil se guarda sin espacios en los extremos', async () => {
  const dominio = prepararDominio();

  const chofer = await dominio.guardarPerfilChofer({ usuario: CHOFER, nombre: '  Ana ', patente: ' AB123CD ', modelo: ' Etios ' });

  assert.deepEqual([chofer.nombre, chofer.patente, chofer.modelo], ['Ana', 'AB123CD', 'Etios']);
});

test('un perfil con algún campo vacío se rechaza y no crea al chofer', async () => {
  const dominio = prepararDominio();

  await assert.rejects(
    dominio.guardarPerfilChofer({ usuario: CHOFER, ...PERFIL, patente: '   ' }),
    { codigo: 'VALIDACION_FALLIDA' },
  );

  assert.equal(await dominio.choferes.buscarPorId(CHOFER.id), null);
});

test('un chofer habilitado se declara disponible y después no disponible', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio);

  const disponible = await dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: true });
  const noDisponible = await dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: false });

  assert.equal(disponible.disponible, true);
  assert.equal(noDisponible.disponible, false);
});

test('un chofer sin habilitación no puede declararse disponible', async () => {
  const dominio = prepararDominio();
  await sembrarChofer(dominio, { habilitado: false });

  await assert.rejects(dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: true }), { codigo: 'CHOFER_NO_HABILITADO' });

  assert.equal((await dominio.choferes.buscarPorId(CHOFER.id)).disponible, false);
});

test('sin perfil cargado no hay chofer al que cambiarle la disponibilidad', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.cambiarDisponibilidad({ usuario: CHOFER, disponible: true }), { codigo: 'NO_ENCONTRADO' });
});
