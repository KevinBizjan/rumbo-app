import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const RALENTIZACION_POR_DEFECTO_MS = 400;
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const entorno = { ...process.env, E2E_LENTO: process.env.E2E_LENTO ?? String(RALENTIZACION_POR_DEFECTO_MS) };

const proceso = spawn(process.execPath, [cli, 'test', '--headed', ...process.argv.slice(2)], { stdio: 'inherit', env: entorno });
proceso.on('close', (codigo) => process.exit(codigo ?? 1));
