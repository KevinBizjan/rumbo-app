import { crearIniciarSesion } from '../../src/dominio/casos-de-uso/iniciar-sesion.js';
import { crearObtenerUsuario } from '../../src/dominio/casos-de-uso/obtener-usuario.js';
import { crearRegistrarUsuario } from '../../src/dominio/casos-de-uso/registrar-usuario.js';
import { crearEmisorFijo } from '../../src/infra/memoria/emisor-fijo.js';
import { crearHasherPlano } from '../../src/infra/memoria/hasher-plano.js';
import { crearRelojFijo } from '../../src/infra/memoria/reloj-fijo.js';
import { crearRepositorioUsuariosMemoria } from '../../src/infra/memoria/repositorio-usuarios-memoria.js';

export const AHORA = new Date('2026-10-01T12:00:00.000Z');
export const EXPIRA_EN = new Date('2026-10-01T13:00:00.000Z');

export function prepararDominio() {
  const usuarios = crearRepositorioUsuariosMemoria();
  const hasher = crearHasherPlano();
  const reloj = crearRelojFijo(AHORA);
  const emisor = crearEmisorFijo({ expiraEn: EXPIRA_EN });
  return {
    usuarios,
    hasher,
    registrarUsuario: crearRegistrarUsuario({ usuarios, hasher, reloj }),
    iniciarSesion: crearIniciarSesion({ usuarios, hasher, emisor }),
    obtenerUsuario: crearObtenerUsuario({ usuarios }),
  };
}
