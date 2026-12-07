#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE"
  exit 1
fi

gunzip -c "$BACKUP_FILE" | docker compose -f vps-stack/docker-compose.yml exec -T postgres \
  psql -U "${POSTGRES_USER:-telepulse_app}" -d "${POSTGRES_DB:-telepulse}"

echo "Database restored successfully from $BACKUP_FILE"
