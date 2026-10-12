CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE choferes (
  usuario_id  uuid PRIMARY KEY,
  nombre      text NOT NULL,
  patente     text NOT NULL,
  modelo      text NOT NULL,
  habilitado  boolean NOT NULL DEFAULT false,
  disponible  boolean NOT NULL DEFAULT false,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE viajes (
  id                     uuid PRIMARY KEY,
  pasajero_id            uuid NOT NULL,
  chofer_id              uuid REFERENCES choferes(usuario_id),
  estado                 text NOT NULL CHECK (estado IN
    ('programado','solicitado','asignado','chofer_en_camino','en_curso','finalizado',
     'cancelado_pasajero','cancelado_chofer','cancelado_operador','sin_choferes_disponibles')),
  origen_lat             double precision NOT NULL CHECK (origen_lat  BETWEEN -90  AND 90),
  origen_lng             double precision NOT NULL CHECK (origen_lng  BETWEEN -180 AND 180),
  destino_lat            double precision NOT NULL CHECK (destino_lat BETWEEN -90  AND 90),
  destino_lng            double precision NOT NULL CHECK (destino_lng BETWEEN -180 AND 180),
  distancia_est_m        integer NOT NULL CHECK (distancia_est_m > 0),
  duracion_est_s         integer NOT NULL CHECK (duracion_est_s > 0),
  precio_estimado_cent   integer NOT NULL CHECK (precio_estimado_cent >= 0),
  distancia_real_m       integer,
  duracion_real_s        integer,
  precio_final_cent      integer,
  base_tarifa_final      text CHECK (base_tarifa_final IN ('recorrido_real','estimacion')),
  programado_para        timestamptz,
  busqueda_desde         timestamptz,
  busqueda_iniciada_en   timestamptz,
  ventana                tstzrange,
  cancelado_por          text CHECK (cancelado_por IN ('pasajero','chofer','operador')),
  motivo_cancelacion     text,
  creado_en              timestamptz NOT NULL DEFAULT now(),
  asignado_en            timestamptz,
  iniciado_en            timestamptz,
  finalizado_en          timestamptz,
  actualizado_en         timestamptz NOT NULL DEFAULT now(),
  version                integer NOT NULL DEFAULT 1,
  CONSTRAINT viajes_activo_tiene_chofer CHECK (
    estado NOT IN ('asignado','chofer_en_camino','en_curso')
    OR (chofer_id IS NOT NULL AND ventana IS NOT NULL)),
  CONSTRAINT viajes_programado_coherente CHECK (
    estado <> 'programado' OR programado_para IS NOT NULL)
);

CREATE UNIQUE INDEX viajes_un_activo_por_chofer ON viajes (chofer_id)
  WHERE estado IN ('chofer_en_camino','en_curso')
     OR (estado = 'asignado' AND programado_para IS NULL);

ALTER TABLE viajes ADD CONSTRAINT viajes_sin_solapamiento
  EXCLUDE USING gist (chofer_id WITH =, ventana WITH &&)
  WHERE (estado IN ('asignado','chofer_en_camino','en_curso'));

CREATE INDEX viajes_pasajero ON viajes (pasajero_id, creado_en DESC);
CREATE INDEX viajes_chofer   ON viajes (chofer_id, creado_en DESC);
CREATE INDEX viajes_busqueda ON viajes (busqueda_desde) WHERE estado = 'programado';

CREATE TABLE ofertas (
  id            uuid PRIMARY KEY,
  viaje_id      uuid NOT NULL REFERENCES viajes(id),
  chofer_id     uuid NOT NULL REFERENCES choferes(usuario_id),
  orden         integer NOT NULL,
  oleada        integer NOT NULL,
  estado        text NOT NULL CHECK (estado IN ('en_espera','pendiente','aceptada','vencida','cancelada')),
  vence_en      timestamptz,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  respondida_en timestamptz,
  UNIQUE (viaje_id, chofer_id)
);
CREATE INDEX ofertas_vencimiento ON ofertas (vence_en) WHERE estado = 'pendiente';
CREATE INDEX ofertas_chofer_pendientes ON ofertas (chofer_id) WHERE estado = 'pendiente';

CREATE TABLE cobros (
  id         uuid PRIMARY KEY,
  viaje_id   uuid NOT NULL UNIQUE REFERENCES viajes(id),
  monto_cent integer NOT NULL CHECK (monto_cent >= 0),
  estado     text NOT NULL CHECK (estado IN ('aprobado','rechazado')),
  referencia text NOT NULL,
  creado_en  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notificaciones (
  id         uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  viaje_id   uuid REFERENCES viajes(id),
  tipo       text NOT NULL,
  mensaje    text NOT NULL,
  leida      boolean NOT NULL DEFAULT false,
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notificaciones_usuario ON notificaciones (usuario_id, creado_en DESC);

CREATE TABLE parametros_tarifa (
  id             integer PRIMARY KEY CHECK (id = 1),
  base_cent      integer NOT NULL CHECK (base_cent >= 0),
  por_km_cent    integer NOT NULL CHECK (por_km_cent >= 0),
  por_min_cent   integer NOT NULL CHECK (por_min_cent >= 0),
  minima_cent    integer NOT NULL CHECK (minima_cent >= 0),
  distancia_max_m integer NOT NULL CHECK (distancia_max_m > 0)
);

CREATE TABLE zonas (
  id             uuid PRIMARY KEY,
  nombre         text NOT NULL,
  centro_lat     double precision NOT NULL CHECK (centro_lat BETWEEN -90  AND 90),
  centro_lng     double precision NOT NULL CHECK (centro_lng BETWEEN -180 AND 180),
  radio_m        integer NOT NULL CHECK (radio_m > 0),
  activa         boolean NOT NULL DEFAULT true,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotencia (
  usuario_id   uuid NOT NULL,
  clave        text NOT NULL,
  huella       text NOT NULL,
  estado       text NOT NULL CHECK (estado IN ('en_proceso','completada')),
  codigo_http  integer,
  respuesta    jsonb,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, clave)
);
