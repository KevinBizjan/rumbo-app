import { z } from 'zod';

const esquemaDelCursor = z.tuple([z.iso.datetime(), z.uuid()]);

// El cliente lo trata como texto opaco: son el creadoEn y el id del último viaje de la página.
export function codificarCursor({ creadoEn, id }) {
  return Buffer.from(JSON.stringify([creadoEn.toISOString(), id])).toString('base64url');
}

export function decodificarCursor(texto) {
  try {
    const resultado = esquemaDelCursor.safeParse(JSON.parse(Buffer.from(texto, 'base64url').toString('utf8')));
    if (!resultado.success) return null;
    const [creadoEn, id] = resultado.data;
    return { creadoEn: new Date(creadoEn), id };
  } catch {
    return null;
  }
}
