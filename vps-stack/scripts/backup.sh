#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${1:-./backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/telepulse_${STAMP}.sql.gz"

docker compose -f vps-stack/docker-compose.yml exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-telepulse_app}" "${POSTGRES_DB:-telepulse}" | gzip > "$OUT_FILE"

echo "Backup created: $OUT_FILE"
