#!/usr/bin/env bash
# Puts the site's data back from a copy (stage 12, Z3; ADR-038). On the server:
#   ./deploy/restore.sh                 # what copies there are
#   ./deploy/restore.sh latest          # the newest one
#   ./deploy/restore.sh 1a2b3c4d        # that one
#   ./deploy/restore.sh latest --yes    # without the question
# On a new server: clone, the same .env (BACKUP_* as they were), then this and ./deploy/update.sh.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f deploy/docker-compose.yml)
[[ -f .env ]] || { echo "Нет .env (docs/deploy.md, раздел 2)." >&2; exit 2; }

copy="${1:-}"
"${compose[@]}" build --quiet backup
if [[ -z "$copy" ]]; then
  "${compose[@]}" run --rm --no-deps backup /opt/backup/backup.sh list
  echo "Вернуть копию: ./deploy/restore.sh <ID из первого столбца | latest>"
  exit 0
fi
if [[ ! "$copy" =~ ^(latest|[0-9a-f]{8,64})$ ]]; then
  echo "Не та копия: '$copy' — нужен ID из ./deploy/restore.sh или latest" >&2
  exit 2
fi
if [[ "${2:-}" != "--yes" ]]; then
  echo "Сайт остановится, база и файлы станут такими, как в копии «$copy»."
  echo "Нынешние данные не удаляются: они переедут в папку before-restore-… рядом."
  read -r -p "Вернуть копию? (да/нет) " answer
  [[ "$answer" == "да" ]] || { echo "Ничего не изменено."; exit 1; }
fi

echo "== останавливаем сайт"
"${compose[@]}" stop app backup
# Whatever happens to the copy, the site is started again: the exchange is done last, by renames.
trap '"${compose[@]}" up -d app backup' EXIT
"${compose[@]}" run --rm --no-deps backup /opt/backup/restore.sh "$copy"
echo "== запускаем сайт"
