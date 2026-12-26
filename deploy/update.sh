#!/usr/bin/env bash
# Brings the site on this server to the newest commit of a branch (stage 10, S1).
#   ./deploy/update.sh                      # the branch the server is on now
#   ./deploy/update.sh main                 # another branch
# Run from anywhere inside the checkout. The database and files live in the Docker volume
# `sinf-data` and are kept. A local change to a tracked file stops the update instead of being
# thrown away: the server's checkout is meant to hold nothing but `.env`.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f deploy/docker-compose.yml)

branch="${1:-}"
if [[ -z "$branch" ]]; then
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if [[ "$branch" == "HEAD" ]]; then
    branch="$(cat .deploy-branch 2>/dev/null || true)"
  fi
fi
if [[ ! "$branch" =~ ^[A-Za-z0-9._/-]+$ ]]; then
  echo "Не та ветка: '$branch'" >&2
  exit 2
fi

if [[ ! -f .env ]]; then
  echo "Нет .env: скопируйте .env.example в .env и заполните (docs/deploy.md, раздел 2)." >&2
  exit 2
fi
# The secrets printed in .env.example are public. The new version would refuse to start with them
# (apps/server/src/config.ts), so it is asked here, while the old one still works.
if grep -qE '^SESSION_SECRET=["'"'"']?change-me' .env || grep -qE '^DEMO_TEACHER_PASSWORD=["'"'"']?demo1234["'"'"']?[[:space:]]*$' .env; then
  echo "В .env остались SESSION_SECRET или DEMO_TEACHER_PASSWORD из примера: они всем известны." >&2
  echo "Впишите свои (docs/deploy.md, раздел 2.2) и запустите снова. Сайт не тронут." >&2
  exit 2
fi
# The domain Caddy serves, from .env: read by hand, since .env is not a shell script.
SINF_DOMAIN="$(grep -E '^SINF_DOMAIN=' .env | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
if [[ -z "$SINF_DOMAIN" ]]; then
  echo "В .env нет SINF_DOMAIN — сайт будет только по http://IP (docs/deploy.md, раздел 2)." >&2
fi
export SINF_DOMAIN="${SINF_DOMAIN:-:80}"
if ! grep -qE '^BACKUP_S3_URL=.+' .env; then
  echo "В .env нет BACKUP_S3_URL — копии данных лежат на этом же сервере и пропадут вместе с ним" >&2
  echo "(docs/deploy.md, раздел 2.5)." >&2
fi

echo "== ветка $branch"
git fetch --quiet origin "$branch"
git -c advice.detachedHead=false checkout --quiet --detach "origin/$branch"
echo "$branch" > .deploy-branch
git log -1 --format='   %h %s (%ci)'

echo "== сборка и запуск"
"${compose[@]}" up -d --build

echo "== проверка"
for _ in $(seq 1 60); do
  if "${compose[@]}" exec -T app node -e \
    "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
    2>/dev/null; then
    echo "   сайт отвечает: https://${SINF_DOMAIN#:80}"
    # Old images of earlier builds take gigabytes on a small server.
    docker image prune -f >/dev/null || true
    exit 0
  fi
  sleep 2
done
echo "Сайт не ответил за 2 минуты. Журнал: ${compose[*]} logs --tail=100 app" >&2
exit 1
