import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { esquemaConfig } from '../src/config.js';
import { crearHasherArgon2 } from '../src/infra/externos/hasher-argon2.js';

const USUARIOS_DE_PRUEBA = [
  { id: '00000000-0000-4000-8000-000000000001', email: 'admin@rumbo.test', nombre: 'Admin Rumbo', rol: 'administrador', password: 'Admin-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000002', email: 'operador@rumbo.test', nombre: 'Operador Rumbo', rol: 'operador', password: 'Operador-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000011', email: 'pasajero1@rumbo.test', nombre: 'Pasajero Uno', rol: 'pasajero', password: 'Pasajero-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000012', email: 'pasajero2@rumbo.test', nombre: 'Pasajero Dos', rol: 'pasajero', password: 'Pasajero-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000021', email: 'chofer1@rumbo.test', nombre: 'Chofer Uno', rol: 'chofer', password: 'Chofer-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000022', email: 'chofer2@rumbo.test', nombre: 'Chofer Dos', rol: 'chofer', password: 'Chofer-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000023', email: 'chofer3@rumbo.test', nombre: 'Chofer Tres', rol: 'chofer', password: 'Chofer-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000024', email: 'chofer4@rumbo.test', nombre: 'Chofer Cuatro', rol: 'chofer', password: 'Chofer-2026-Rumbo' },
  { id: '00000000-0000-4000-8000-000000000025', email: 'chofer5@rumbo.test', nombre: 'Chofer Cinco', rol: 'chofer', password: 'Chofer-2026-Rumbo' },
];

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const pool = crearPool({ url: config.urlBase, logger });
const hasher = await crearHasherArgon2({ memoriaKib: config.argon2MemoriaKib, tiempo: config.argon2Tiempo });

let creados = 0;
for (const { password, ...usuario } of USUARIOS_DE_PRUEBA) {
  const { rowCount } = await pool.query(
    `INSERT INTO usuarios (id, email, nombre, rol, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING`,
    [usuario.id, usuario.email, usuario.nombre, usuario.rol, await hasher.hashear(password)],
  );
  creados += rowCount;
}
logger.info('Usuarios de prueba cargados', { servicio: 'identity', creados, yaExistian: USUARIOS_DE_PRUEBA.length - creados });
await pool.end();
