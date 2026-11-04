import { parseArgs } from 'node:util';
import { crearVerificaciones, ejecutarVerificaciones, resumir } from './verificaciones.js';

const TIMEOUT_MS = 8000;
const OPCIONES = {
  url: { type: 'string' },
  usuario: { type: 'string' },
  clave: { type: 'string' },
  'sin-demo': { type: 'boolean', default: false },
};

const escribir = (texto) => process.stdout.write(`${texto}\n`);

function leerArgumentos(argv, entorno) {
  const { values } = parseArgs({ args: argv, options: OPCIONES, strict: true });
  if (!values.url) throw new Error('Falta --url, por ejemplo --url https://rumbo.ejemplo.com');
  return {
    base: values.url.replace(/\/+$/, ''),
    usuario: values.usuario ?? entorno.HUMO_USUARIO,
    clave: values.clave ?? entorno.HUMO_CLAVE,
    sinDemo: values['sin-demo'],
  };
}

function crearPedir(base) {
  return async function pedir(ruta, { metodo = 'GET', cuerpo, token } = {}) {
    const encabezados = {};
    if (token) encabezados.Authorization = `Bearer ${token}`;
    if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';
    const respuesta = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: encabezados,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { estado: respuesta.status, encabezados: respuesta.headers, texto: await respuesta.text() };
  };
}

let argumentos;
try {
  argumentos = leerArgumentos(process.argv.slice(2), process.env);
} catch (error) {
  escribir(error.message);
  escribir('Uso: npm run humo -- --url <direccion> [--usuario <email> --clave <contraseña>] [--sin-demo]');
  process.exit(1);
}

escribir(`Comprobando ${argumentos.base}`);
const resultados = await ejecutarVerificaciones(crearVerificaciones(argumentos), crearPedir(argumentos.base));
const resumen = resumir(resultados);
for (const linea of resumen.lineas) escribir(linea);
escribir('');
escribir(resumen.final);
process.exit(resumen.fallas > 0 ? 1 : 0);
