import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { setTimeout as pausar } from 'node:timers/promises';

const RAIZ = path.join(import.meta.dirname, '..', '..', '..');
const INTENTOS_LISTO = 60;
const PAUSA_LISTO_MS = 500;

// Cada corrida arranca procesos nuevos: el histograma del event loop de /metricas acumula desde que el proceso nace.
export function levantarServicios({ modo }) {
  // Con LOG_LEVEL=warn no se escribe una línea por pedido: el costo de los logs no se mide como si fuera de la tarea.
  const env = { ...process.env, UBICACIONES_MODO: modo, LOG_LEVEL: 'warn' };
  const procesos = ['location', 'trips'].map((servicio) => spawn(
    process.execPath,
    [path.join(RAIZ, 'services', servicio, 'src', 'servidor.js')],
    { env, stdio: 'ignore' },
  ));

  return {
    async detener() {
      const terminados = procesos.map((proceso) => (proceso.exitCode === null ? once(proceso, 'exit') : null));
      for (const proceso of procesos) proceso.kill();
      await Promise.all(terminados);
    },
  };
}

export async function esperarListo(url) {
  for (let intento = 0; intento < INTENTOS_LISTO; intento++) {
    try {
      if ((await fetch(`${url}/ready`)).ok) return;
    } catch {
      // El servicio todavía no escucha.
    }
    await pausar(PAUSA_LISTO_MS);
  }
  throw new Error(`${url} no quedó listo: ¿los puertos están libres y se corrió npm run setup?`);
}

export async function estaOcupado(url) {
  try {
    await fetch(`${url}/health`);
    return true;
  } catch {
    return false;
  }
}

// El simulador corre como proceso aparte para que su event loop no se mezcle con el de autocannon.
export function lanzarSimulador({ choferes, duracionS }) {
  const proceso = spawn(
    process.execPath,
    [path.join(RAIZ, 'tools', 'simulador', 'src', 'simular.js'), '--choferes', String(choferes), '--duracion-s', String(duracionS)],
    { env: { ...process.env, LOG_LEVEL: 'warn' }, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const salida = [];
  proceso.stdout.on('data', (trozo) => salida.push(trozo));
  const resumen = once(proceso, 'exit').then(([codigo]) => {
    if (codigo !== 0) throw new Error(`El simulador terminó con código ${codigo}`);
    return JSON.parse(Buffer.concat(salida).toString());
  });
  return { resumen, detener: () => proceso.kill() };
}

// Solo trips: la aceptación no consulta a location. El bloqueo se elige por variable de entorno, como en producción.
export function levantarTrips({ bloqueo }) {
  const env = { ...process.env, BLOQUEO_VIAJES: bloqueo, LOG_LEVEL: 'warn' };
  const proceso = spawn(process.execPath, [path.join(RAIZ, 'services', 'trips', 'src', 'servidor.js')], { env, stdio: 'ignore' });

  return {
    async detener() {
      const terminado = proceso.exitCode === null ? once(proceso, 'exit') : null;
      proceso.kill();
      await terminado;
    },
  };
}
