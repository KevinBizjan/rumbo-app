CREATE TABLE usuarios (
  id            uuid PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  nombre        text NOT NULL,
  rol           text NOT NULL CHECK (rol IN ('pasajero','chofer','operador','administrador')),
  password_hash text NOT NULL,
  activo        boolean NOT NULL DEFAULT true,
  creado_en     timestamptz NOT NULL DEFAULT now()
);
