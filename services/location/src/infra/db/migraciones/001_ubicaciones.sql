CREATE TABLE ultima_ubicacion (
  chofer_id      uuid PRIMARY KEY,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  registrado_en  timestamptz NOT NULL
);

CREATE TABLE historial_ubicaciones (
  id             bigserial PRIMARY KEY,
  chofer_id      uuid NOT NULL,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  registrado_en  timestamptz NOT NULL
);
CREATE INDEX historial_chofer_tiempo ON historial_ubicaciones (chofer_id, registrado_en);
