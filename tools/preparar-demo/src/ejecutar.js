import { exec, execFile } from 'node:child_process';

const TAMANO_MAXIMO_BYTES = 10 * 1024 * 1024;

export function ejecutar(comando, argumentos) {
  return new Promise((resolver) => {
    execFile(comando, argumentos, { maxBuffer: TAMANO_MAXIMO_BYTES }, (error, salida, errores) => resolver(resultadoDe(error, salida, errores)));
  });
}

export function ejecutarEnShell(comando) {
  return new Promise((resolver) => {
    exec(comando, { maxBuffer: TAMANO_MAXIMO_BYTES }, (error, salida, errores) => resolver(resultadoDe(error, salida, errores)));
  });
}

function resultadoDe(error, salida, errores) {
  return { codigo: codigoDe(error), salida, errores: errores || error?.message || '' };
}

function codigoDe(error) {
  if (!error) return 0;
  return typeof error.code === 'number' ? error.code : 1;
}
