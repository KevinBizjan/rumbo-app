import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { leerConfig } from './config.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESCENARIOS = ['estimaciones', 'ubicaciones', 'aceptaciones'];
const UMBRAL_SUPERADO = 99;
const OPCIONES = {
  perfil: { type: 'string' },
  destino: { type: 'string' },
};

const escribir = (texto) => process.stdout.write(`${texto}\n`);

// k6 lee el reporte HTML de variables de entorno, no de opciones de línea de comandos.
function ejecutarK6(escenario, { perfil, destino }) {
  const reporte = `k6/resultados/${escenario}-${perfil}-${destino}.html`;
  const entorno = { ...process.env, K6_WEB_DASHBOARD: 'true', K6_WEB_DASHBOARD_EXPORT: reporte, K6_WEB_DASHBOARD_PERIOD: '1s' };
  const argumentos = ['run', '-e', `PERFIL=${perfil}`, '-e', `DESTINO=${destino}`, `k6/escenarios/${escenario}.js`];
  return new Promise((resolver) => {
    const proceso = spawn('k6', argumentos, { cwd: RAIZ, env: entorno, stdio: 'inherit' });
    proceso.on('error', (error) => {
      escribir(error.code === 'ENOENT' ? '[falla] No se encontró k6 en el PATH: instalalo desde https://grafana.com/docs/k6/latest/set-up/install-k6/' : `[falla] ${error.message}`);
      resolver(1);
    });
    proceso.on('close', (codigo) => resolver(codigo ?? 1));
  });
}

function elegirEscenarios(pedidos) {
  const elegidos = pedidos.includes('todos') ? ESCENARIOS : pedidos;
  const desconocido = elegidos.find((escenario) => !ESCENARIOS.includes(escenario));
  if (elegidos.length === 0) throw new Error('Falta el escenario');
  if (desconocido) throw new Error(`Escenario "${desconocido}" desconocido`);
  return elegidos;
}

async function correr(escenarios, config) {
  await mkdir(join(RAIZ, 'k6', 'resultados'), { recursive: true });
  let peor = 0;
  for (const escenario of escenarios) {
    escribir(`\n== ${escenario} (perfil ${config.perfil}, destino ${config.destino}) ==`);
    const codigo = await ejecutarK6(escenario, config);
    if (codigo === UMBRAL_SUPERADO && config.perfil === 'estres') escribir('La prueba se cortó porque un escalón superó un umbral: es el punto de quiebre que busca el perfil estres (tabla en k6/resultados).');
    peor = Math.max(peor, codigo);
  }
  return peor;
}

try {
  const { values, positionals } = parseArgs({ args: process.argv.slice(2), options: OPCIONES, allowPositionals: true, strict: true });
  const config = leerConfig({ PERFIL: values.perfil, DESTINO: values.destino });
  process.exitCode = await correr(elegirEscenarios(positionals), config);
} catch (error) {
  escribir(`[falla] ${error.message}`);
  escribir(`Uso: node k6/correr.js <${ESCENARIOS.join('|')}|todos>... [--perfil demo|carga|estres] [--destino desarrollo|produccion]`);
  process.exit(1);
}
