import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const almacen = new AsyncLocalStorage();

export function obtenerContexto() {
  return almacen.getStore() ?? {};
}

export function agregarAlContexto(campos) {
  Object.assign(almacen.getStore() ?? {}, campos);
}

export function contextoDePedido(req, res, next) {
  const idPedido = randomUUID();
  res.setHeader('X-Request-Id', idPedido);
  almacen.run({ idPedido }, next);
}
