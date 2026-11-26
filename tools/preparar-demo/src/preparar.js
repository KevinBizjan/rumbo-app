import { createInterface } from 'node:readline/promises';
import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { comprobarCompose, interpretarEstado } from './compose.js';
import { esquemaEntorno, leerArgumentos } from './config.js';
import { comprobarDatos } from './datos.js';
import { ejecutar, ejecutarEnShell } from './ejecutar.js';
import { comprobarEntorno } from './entorno-demo.js';
import { resumir } from './resumen.js';
import { comprobarSalud } from './salud.js';

const PUERTO_WEB = 8080;
const LINEAS_DE_ERROR_VISIBLES = 15;

const escribir = (texto) => process.stdout.write(`${texto}\n`);
const entorno = cargarConfig(esquemaEntorno, process.env);
const logger = crearLogger({ nivel: 'error', escribir: (linea) => process.stderr.write(`${linea}\n`) });

let argumentos;
try {
  argumentos = leerArgumentos(process.argv.slice(2));
} catch (error) {
  escribir(`Argumentos inválidos: ${error.message}`);
  escribir('Opciones: --sin-borrar (conserva los datos), --solo-comprobar (no toca Docker), --si (no pide confirmación)');
  process.exit(1);
}

if (!argumentos.soloComprobar) {
  if (!argumentos.sinBorrar) {
    await confirmarBorrado(argumentos.confirmado);
    await paso('Apagando los servicios y borrando los datos', () => ejecutar('docker', ['compose', 'down', '-v']));
  }
  await paso('Levantando los servicios (puede tardar unos minutos)', () => ejecutar('docker', ['compose', 'up', '-d', '--build', '--wait']));
  await paso('Cargando los datos de prueba', () => ejecutarEnShell('npm run setup'));
}

escribir('-> Comprobando que todo esté listo...');
const contador = crearContador(entorno.urlsDeBase);
const resultados = await comprobaciones(contador.contar);
await contador.cerrar();

const resumen = resumir(resultados);
for (const linea of resumen.lineas) escribir(linea);
escribir('');
escribir(resumen.final);
process.exit(resumen.fallas > 0 ? 1 : 0);

async function confirmarBorrado(confirmado) {
  if (confirmado) return;
  if (!process.stdin.isTTY) {
    escribir('Esto borra los datos de la base. Sin una terminal interactiva hay que pasar --si, o usar --sin-borrar.');
    process.exit(1);
  }
  const interfaz = createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await interfaz.question('Esto BORRA todos los datos de la base y los vuelve a cargar. Escribí "si" para continuar: ');
  interfaz.close();
  if (respuesta.trim().toLowerCase() !== 'si') {
    escribir('Cancelado: no se tocó nada.');
    process.exit(1);
  }
}

async function paso(titulo, ejecucion) {
  escribir(`-> ${titulo}...`);
  const { codigo, salida, errores } = await ejecucion();
  if (codigo === 0) return;
  escribir(`[falla] ${titulo}`);
  escribir((errores || salida).trim().split('\n').slice(-LINEAS_DE_ERROR_VISIBLES).join('\n'));
  process.exit(1);
}

async function comprobaciones(contar) {
  const [compose, ...servicios] = await Promise.all([
    comprobarEstadoDeCompose(),
    ...Object.entries(entorno.puertos).map(([nombre, puerto]) => comprobarSalud({ nombre, url: `http://localhost:${puerto}` })),
    comprobarSalud({ nombre: 'web', url: `http://localhost:${PUERTO_WEB}`, rutas: ['/'] }),
  ]);
  const datos = await comprobarDatos({ contar });
  return [compose, ...servicios, datos, comprobarEntorno(process.env)];
}

async function comprobarEstadoDeCompose() {
  const { codigo, salida, errores } = await ejecutar('docker', ['compose', 'ps', '-a', '--format', 'json']);
  if (codigo !== 0) return { nombre: 'Servicios de Docker', estado: 'falla', detalle: [errores.trim().split('\n')[0]] };
  return comprobarCompose(interpretarEstado(salida));
}

function crearContador(urlsDeBase) {
  const pools = new Map();
  return {
    async contar(base, consulta) {
      if (!pools.has(base)) pools.set(base, crearPool({ url: urlsDeBase[base], logger }));
      const { rows: [{ cantidad }] } = await pools.get(base).query(consulta);
      return cantidad;
    },
    cerrar: () => Promise.all([...pools.values()].map((pool) => pool.end())),
  };
}
