import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

export async function crearHasherArgon2({ memoriaKib, tiempo }) {
  const opciones = { type: argon2.argon2id, memoryCost: memoriaKib, timeCost: tiempo, parallelism: 1 };
  const hashFicticio = await argon2.hash(randomBytes(32).toString('hex'), opciones);
  return {
    hashFicticio,
    hashear: (password) => argon2.hash(password, opciones),
    verificar: (hash, password) => argon2.verify(hash, password),
  };
}
