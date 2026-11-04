#!/bin/sh
# Restaura una base desde un respaldo, reemplazando lo que tiene:
#   ./restaurar.sh respaldos/2026-11-04-0300 trips_db
# Conviene parar los servicios que la usan antes (docker compose stop trips) y volver a levantarlos después.
set -eu

cd "$(dirname "$0")"

carpeta="${1:?Falta la carpeta del respaldo. Uso: ./restaurar.sh <carpeta> <identity_db|trips_db|location_db>}"
base="${2:?Falta la base a restaurar}"
case "$base" in
  identity_db|trips_db|location_db) ;;
  *) echo "Base desconocida: $base" >&2; exit 1 ;;
esac
[ -f "$carpeta/$base.dump" ] || { echo "No existe $carpeta/$base.dump" >&2; exit 1; }

usuario=$(grep '^POSTGRES_USER=' .env | cut -d= -f2-)
docker compose exec -T postgres pg_restore -U "$usuario" -d "$base" --clean --if-exists --no-owner < "$carpeta/$base.dump"
echo "Restaurada $base desde $carpeta"
