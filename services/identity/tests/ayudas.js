import { once } from 'node:events';
import { cargarConfig } from '@rumbo/shared/config.js';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { carpetaMigraciones, componer } from '../src/composicion.js';
import { esquemaConfig } from '../src/config.js';

export async function levantarIdentity(variables = {}) {
  const config = cargarConfig(esquemaConfig, {
    ...process.env,
    IDENTITY_DATABASE_URL: process.env.IDENTITY_TEST_DATABASE_URL,
    LOGIN_LIMITE: '1000',
    ...variables,
  });
  const base = await prepararBaseDeTest(config.urlBase, carpetaMigraciones);
  await base.query('TRUNCATE usuarios, idempotencia');
  const lineasDeLog = [];
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineasDeLog.push(linea) });
  const { app, alCerrar } = await componer({ config, logger });
  const servidor = app.listen(0);
  await once(servidor, 'listening');

  return {
    app,
    url: `http://localhost:${servidor.address().port}`,
    base,
    config,
    lineasDeLog,
    async cerrar() {
      await new Promise((resolve) => servidor.close(resolve));
      await alCerrar();
      await base.end();
    },
  };
}

export function crearCliente(url) {
  const enviar = (ruta, cuerpo, encabezados = {}) => fetch(`${url}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...encabezados },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  });
  return {
    registrar: (datos, clave = crypto.randomUUID()) => enviar('/auth/registro', datos, { 'Idempotency-Key': clave }),
    login: (datos) => enviar('/auth/login', datos),
    yo: (token) => fetch(`${url}/auth/yo`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    enviar,
  };
}
