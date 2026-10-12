import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';

export function crearCobroSimulado({ demoraMs }) {
  return {
    async cobrar() {
      if (demoraMs > 0) await esperar(demoraMs);
      return { estado: 'aprobado', referencia: `sim-${randomUUID()}` };
    },
  };
}
