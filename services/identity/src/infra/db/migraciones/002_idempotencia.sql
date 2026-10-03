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
