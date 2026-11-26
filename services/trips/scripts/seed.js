import { cargarConfig } from '@rumbo/shared/config.js';
import { crearPool } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { esquemaConfig } from '../src/config.js';

const PARAMETROS = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };

const ZONA_INICIAL = {
  id: '00000000-0000-4000-8000-000000000101',
  nombre: 'Resistencia',
  centroLat: -27.4512,
  centroLng: -58.9867,
  radioM: 15000,
};

// Los ids coinciden con los usuarios que siembra identity.
const CHOFERES = [
  { id: '00000000-0000-4000-8000-000000000021', nombre: 'Chofer Uno', patente: 'AA101AA', modelo: 'Toyota Etios', habilitado: true },
  { id: '00000000-0000-4000-8000-000000000022', nombre: 'Chofer Dos', patente: 'AA102AA', modelo: 'Chevrolet Onix', habilitado: true },
  { id: '00000000-0000-4000-8000-000000000023', nombre: 'Chofer Tres', patente: 'AA103AA', modelo: 'Volkswagen Gol', habilitado: true },
  { id: '00000000-0000-4000-8000-000000000024', nombre: 'Chofer Cuatro', patente: 'AA104AA', modelo: 'Fiat Cronos', habilitado: true },
  { id: '00000000-0000-4000-8000-000000000025', nombre: 'Chofer Cinco', patente: 'AA105AA', modelo: 'Renault Sandero', habilitado: false },
];

const config = cargarConfig(esquemaConfig, process.env);
const logger = crearLogger({ nivel: config.nivelLog });
const pool = crearPool({ url: config.urlBase, logger });

const { rowCount: parametros } = await pool.query(
  `INSERT INTO parametros_tarifa (id, base_cent, por_km_cent, por_min_cent, minima_cent, distancia_max_m)
   VALUES (1, $1, $2, $3, $4, $5)
   ON CONFLICT DO NOTHING`,
  [PARAMETROS.baseCent, PARAMETROS.porKmCent, PARAMETROS.porMinCent, PARAMETROS.minimaCent, PARAMETROS.distanciaMaxM],
);

const { rowCount: zonas } = await pool.query(
  `INSERT INTO zonas (id, nombre, centro_lat, centro_lng, radio_m, activa)
   VALUES ($1, $2, $3, $4, $5, true)
   ON CONFLICT DO NOTHING`,
  [ZONA_INICIAL.id, ZONA_INICIAL.nombre, ZONA_INICIAL.centroLat, ZONA_INICIAL.centroLng, ZONA_INICIAL.radioM],
);

let choferes = 0;
for (const chofer of CHOFERES) {
  const { rowCount } = await pool.query(
    `INSERT INTO choferes (usuario_id, nombre, patente, modelo, habilitado)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING`,
    [chofer.id, chofer.nombre, chofer.patente, chofer.modelo, chofer.habilitado],
  );
  choferes += rowCount;
}

logger.info('Datos de prueba cargados', { servicio: 'trips', parametros, zonas, choferes, yaExistian: CHOFERES.length - choferes });
await pool.end();
