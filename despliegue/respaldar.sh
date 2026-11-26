#!/bin/sh
# Guarda una copia de las tres bases en respaldos/AAAA-MM-DD-HHMM/ y borra las de más de 14 días.
# Se corre en el servidor, dentro de la carpeta del despliegue. Para que corra solo cada noche:
#   0 3 * * * cd /opt/rumbo && ./respaldar.sh >> respaldos/respaldar.log 2>&1
set -eu

cd "$(dirname "$0")"
[ -f .env ] || { echo "Falta el archivo .env en $(pwd)" >&2; exit 1; }
usuario=$(grep '^POSTGRES_USER=' .env | cut -d= -f2-)

carpeta="respaldos/$(date +%Y-%m-%d-%H%M)"
mkdir -p "$carpeta"

for base in identity_db trips_db location_db; do
  docker compose exec -T postgres pg_dump -U "$usuario" -Fc "$base" > "$carpeta/$base.dump"
done

find respaldos -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "Respaldo guardado en $carpeta"
