import path from 'node:path';
import { crearPool } from '@rumbo/shared/db.js';
import { crearStoreIdempotenciaPg } from '@rumbo/shared/idempotencia-pg.js';
import { crearIniciarSesion } from './dominio/casos-de-uso/iniciar-sesion.js';
import { crearObtenerUsuario } from './dominio/casos-de-uso/obtener-usuario.js';
import { crearRegistrarUsuario } from './dominio/casos-de-uso/registrar-usuario.js';
import { crearRepositorioUsuariosPg } from './infra/db/repositorio-usuarios-pg.js';
import { crearEmisorJwt } from './infra/externos/emisor-jwt.js';
import { crearHasherArgon2 } from './infra/externos/hasher-argon2.js';
import { relojSistema } from './infra/externos/reloj-sistema.js';
import { crearApp } from './infra/http/app.js';

export const carpetaMigraciones = path.join(import.meta.dirname, 'infra', 'db', 'migraciones');

export async function componer({ config, logger }) {
  const pool = crearPool({ url: config.urlBase, logger });
  const usuarios = crearRepositorioUsuariosPg(pool);
  const hasher = await crearHasherArgon2({ memoriaKib: config.argon2MemoriaKib, tiempo: config.argon2Tiempo });
  const emisor = crearEmisorJwt({ secreto: config.secretoJwt, expiraMin: config.jwtExpiraMin, reloj: relojSistema });
  const storeIdempotencia = crearStoreIdempotenciaPg(pool);

  const casosDeUso = {
    registrarUsuario: crearRegistrarUsuario({ usuarios, hasher, reloj: relojSistema }),
    iniciarSesion: crearIniciarSesion({ usuarios, hasher, emisor }),
    obtenerUsuario: crearObtenerUsuario({ usuarios }),
  };

  const app = crearApp({ pool, carpetaMigraciones, casosDeUso, storeIdempotencia, config, logger });
  return { app, storeIdempotencia, alCerrar: () => pool.end() };
}
