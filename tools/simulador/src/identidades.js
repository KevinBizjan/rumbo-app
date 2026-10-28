import { SignJWT } from 'jose';

const PREFIJO_CHOFER = '00000000-0000-4000-a000-';
const PREFIJO_PASAJERO = '00000000-0000-4000-b000-';

export const patronPasajero = `${PREFIJO_PASAJERO}%`;

// Ids fijos y reconocibles: cada corrida limpia y vuelve a sembrar exactamente las mismas filas.
export const idDeChofer = (indice) => idConPrefijo(PREFIJO_CHOFER, indice);
export const idDePasajero = (indice) => idConPrefijo(PREFIJO_PASAJERO, indice);

function idConPrefijo(prefijo, indice) {
  return `${prefijo}${indice.toString(16).padStart(12, '0')}`;
}

// Firma igual que identity pero sin pasar por el login, así no choca con su rate limit.
export async function firmarToken({ id, rol }, { secreto, validezS }) {
  const ahoraS = Math.floor(Date.now() / 1000);
  return new SignJWT({ rol })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt(ahoraS)
    .setExpirationTime(ahoraS + validezS)
    .sign(new TextEncoder().encode(secreto));
}
