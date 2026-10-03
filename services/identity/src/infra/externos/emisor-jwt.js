import { SignJWT } from 'jose';

export function crearEmisorJwt({ secreto, expiraMin, reloj }) {
  const clave = new TextEncoder().encode(secreto);
  return {
    async emitir({ id, rol }) {
      const emitidoS = Math.floor(reloj.ahora().getTime() / 1000);
      const expiraS = emitidoS + expiraMin * 60;
      const token = await new SignJWT({ rol })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(id)
        .setIssuedAt(emitidoS)
        .setExpirationTime(expiraS)
        .sign(clave);
      return { token, expiraEn: new Date(expiraS * 1000) };
    },
  };
}
