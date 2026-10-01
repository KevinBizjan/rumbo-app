import { SignJWT } from 'jose';

export function crearEmisorJwt({ secreto, expiraMin, reloj }) {
  const clave = new TextEncoder().encode(secreto);
  return {
    async emitir({ id, rol }) {
      const emitidoEn = reloj.ahora();
      const expiraEn = new Date(emitidoEn.getTime() + expiraMin * 60_000);
      const token = await new SignJWT({ rol })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(id)
        .setIssuedAt(enSegundos(emitidoEn))
        .setExpirationTime(enSegundos(expiraEn))
        .sign(clave);
      return { token, expiraEn };
    },
  };
}

function enSegundos(fecha) {
  return Math.floor(fecha.getTime() / 1000);
}
