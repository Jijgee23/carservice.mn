#!/usr/bin/env bash
# Прод серверт (Ubuntu, /home/ubuntu/carcare.mn) шинэчлэлт гаргах нэг команд.
# Ашиглах: cd /home/ubuntu/carcare.mn && bash scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> git pull"
BEFORE=$(git rev-parse HEAD)
git pull --ff-only
AFTER=$(git rev-parse HEAD)

if [ "$BEFORE" = "$AFTER" ]; then
  echo "==> Шинэ commit алга ($AFTER) — зогсож байна."
  exit 0
fi

CHANGED=$(git diff --name-only "$BEFORE" "$AFTER")
echo "==> Өөрчлөгдсөн файл:"
echo "$CHANGED"

if echo "$CHANGED" | grep -qE '^(package\.json|package-lock\.json)$'; then
  echo "==> package.json/lock өөрчлөгдсөн → npm ci (энэ postinstall-аар prisma generate-г ч дуудна)"
  npm ci
elif echo "$CHANGED" | grep -q '^prisma/schema\.prisma$'; then
  echo "==> schema.prisma өөрчлөгдсөн (dependency өөрчлөгдөөгүй) → prisma generate"
  npx prisma generate
else
  echo "==> npm install/prisma generate шаардлагагүй (dependency/schema өөрчлөгдөөгүй)"
fi

# Migration орж ирсэн бол өмнө нь DB-г нөөцөлнө (буцаах цорын ганц зам). Алгасах: SKIP_BACKUP=1 bash scripts/deploy.sh
if echo "$CHANGED" | grep -q '^prisma/migrations/'; then
  if [ "${SKIP_BACKUP:-0}" = "1" ]; then
    echo "==> SKIP_BACKUP=1 — нөөцлөлтийг алгаслаа"
  else
    BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
    mkdir -p "$BACKUP_DIR"
    # .env-ийн DATABASE_URL: хашилт болон Prisma-ийн ?schema=… query-г хасна (pg_dump таньдаггүй).
    DB_URL=$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | sed -e 's/^["'"'"']//' -e 's/["'"'"']$//' -e 's/?.*$//')
    if [ -z "$DB_URL" ]; then
      echo "!! .env-д DATABASE_URL олдсонгүй — нөөцөлж чадсангүй. (Алгасах бол SKIP_BACKUP=1)" >&2
      exit 1
    fi
    BACKUP_FILE="$BACKUP_DIR/pre-deploy-$(date +%Y%m%d-%H%M%S)-${BEFORE:0:7}.dump"
    echo "==> migration өөрчлөгдсөн → pg_dump → $BACKUP_FILE"
    pg_dump "$DB_URL" -Fc -f "$BACKUP_FILE"
    echo "    сэргээх: pg_restore --clean --if-exists -d \"<DATABASE_URL>\" \"$BACKUP_FILE\""
    # Сүүлийн 10 нөөцийг л үлдээнэ.
    ls -1t "$BACKUP_DIR"/pre-deploy-*.dump 2>/dev/null | tail -n +11 | xargs -r rm -f
  fi
fi

echo "==> prisma migrate deploy"
npx prisma migrate deploy

echo "==> npm run build"
npm run build

echo "==> pm2 restart carcare (.env-ийн шинэ утгыг эндээс дахин уншина)"
pm2 restart carcare

echo "==> Дууслаа: $BEFORE → $AFTER"
