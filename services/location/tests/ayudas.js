import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { cargarConfig } from '@rumbo/shared/config.js';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { carpetaMigraciones, componer } from '../src/composicion.js';
import { esquemaConfig } from '../src/config.js';
import { crearRelojManual } from '../src/infra/memoria/reloj-manual.js';

export { AHORA, CENTRO, desplazar } from './dominio/geografia.js';

export const USUARIOS = {
  choferA: { id: '00000000-0000-4000-8000-000000000021', rol: 'chofer' },
  choferB: { id: '00000000-0000-4000-8000-000000000022', rol: 'chofer' },
  pasajero: { id: '00000000-0000-4000-8000-000000000011', rol: 'pasajero' },
  operador: { id: '00000000-0000-4000-8000-000000000002', rol: 'operador' },
  admin: { id: '00000000-0000-4000-8000-000000000001', rol: 'administrador' },
};

const TABLAS = 'ultima_ubicacion, historial_ubicaciones';
const INICIO_DEL_RELOJ = new Date('2026-10-15T12:00:00.000Z');

export function firmarToken({ id, rol }, { secreto = process.env.JWT_SECRET, expiraEnS = 300 } = {}) {
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = codificar({ alg: 'HS256', typ: 'JWT' });
  const carga = codificar({ sub: id, rol, iat: ahora, exp: ahora + expiraEnS });
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${carga}`).digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

export function tokenDe(usuario) {
  return firmarToken(usuario);
}

export const MODOS = ['ingenuo', 'optimizado'];

export function claveInterna() {
  return { 'X-Internal-Key': process.env.INTERNAL_API_KEY };
}

export async function levantarLocation({ variables = {} } = {}) {
  const config = cargarConfig(esquemaConfig, {
    ...process.env,
    LOCATION_DATABASE_URL: process.env.LOCATION_TEST_DATABASE_URL,
    ...variables,
  });
  const base = await prepararBaseDeTest(config.urlBase, carpetaMigraciones);
  const lineasDeLog = [];
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineasDeLog.push(linea) });
  const reloj = crearRelojManual(INICIO_DEL_RELOJ);
  const { app, purga, ubicaciones, alCerrar } = componer({ config, logger, externos: { reloj } });
  const servidor = app.listen(0);
  await once(servidor, 'listening');

  return {
    app,
    url: `http://localhost:${servidor.address().port}`,
    base,
    config,
    reloj,
    purga,
    lineasDeLog,
    // En modo optimizado la base se escribe por lotes: antes de mirarla hay que vaciar el buffer.
    async sincronizar() {
      await ubicaciones.vaciar?.();
    },
    async vaciar() {
      await base.query(`TRUNCATE ${TABLAS}`);
      lineasDeLog.length = 0;
    },
    async cerrar() {
      await new Promise((resolve) => servidor.close(resolve));
      await alCerrar();
      await base.end();
    },
  };
}

export function crearCliente(url) {
  return {
    async pedir(metodo, ruta, { token, cuerpo, encabezados = {} } = {}) {
      const enviaCuerpo = cuerpo !== undefined;
      const respuesta = await fetch(`${url}${ruta}`, {
        method: metodo,
        headers: {
          ...(enviaCuerpo && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
          ...encabezados,
        },
        body: !enviaCuerpo ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
      });
      const texto = await respuesta.text();
      return { estado: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null, texto, encabezados: respuesta.headers };
    },
  };
}
