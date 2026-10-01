/**
 * @typedef {'pasajero' | 'chofer' | 'operador' | 'administrador'} Rol
 *
 * @typedef {object} Usuario
 * @property {string} id  uuid
 * @property {string} email  siempre en minúsculas
 * @property {string} nombre
 * @property {Rol} rol
 * @property {string} passwordHash
 * @property {boolean} activo
 * @property {Date} creadoEn
 */

/**
 * Persistencia de los usuarios. El email es único.
 * @typedef {object} RepositorioUsuarios
 * @property {(usuario: Usuario) => Promise<void>} crear
 *   Inserta un usuario nuevo. Si el email ya existe lanza ErrorDeDominio con codigo EMAIL_YA_REGISTRADO,
 *   también cuando dos registros con el mismo email llegan a la vez.
 * @property {(email: string) => Promise<Usuario | null>} buscarPorEmail  Recibe el email ya normalizado.
 * @property {(id: string) => Promise<Usuario | null>} buscarPorId
 */

export {};
