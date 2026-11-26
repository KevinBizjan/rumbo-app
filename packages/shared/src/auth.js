import { createHash, timingSafeEqual } from 'node:crypto';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { agregarAlContexto } from './contexto.js';
import { crearErrorHttp } from './errores.js';

const esquemaDelToken = z.object({
  sub: z.uuid(),
  rol: z.enum(['pasajero', 'chofer', 'operador', 'administrador']),
});

export function autenticar({ secreto }) {
  const clave = new TextEncoder().encode(secreto);
  return async (req, res, next) => {
    const usuario = await verificarToken(req.headers.authorization, clave);
    if (!usuario) return next(noAutenticado());
    req.usuario = usuario;
    agregarAlContexto({ usuarioId: usuario.id });
    next();
  };
}

export function requerirRol(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.usuario?.rol)) return next();
    next(crearErrorHttp(403, 'PROHIBIDO', 'Tu rol no puede usar esta operación'));
  };
}

export function requerirClaveInterna(clave) {
  const esperada = huella(clave);
  return (req, res, next) => {
    const recibida = req.headers['x-internal-key'];
    if (!recibida || !timingSafeEqual(huella(recibida), esperada)) return next(noAutenticado());
    const idPedidoOrigen = req.headers['x-request-id'];
    if (z.uuid().safeParse(idPedidoOrigen).success) agregarAlContexto({ idPedidoOrigen });
    next();
  };
}

async function verificarToken(encabezado, clave) {
  const [, token] = /^Bearer (\S+)$/.exec(encabezado ?? '') ?? [];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, clave, { algorithms: ['HS256'], requiredClaims: ['exp'] });
    const { sub, rol } = esquemaDelToken.parse(payload);
    return { id: sub, rol };
  } catch {
    return null;
  }
}

// Comparar huellas de igual largo evita que el tiempo o el largo revelen la clave.
function huella(texto) {
  return createHash('sha256').update(texto).digest();
}

function noAutenticado() {
  return crearErrorHttp(401, 'NO_AUTENTICADO', 'No autenticado');
}
