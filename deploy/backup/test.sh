#!/usr/bin/env bash
# CI's proof that a copy can be brought back (stage 12, Z3; ADR-038). Makes its own .env and wipes the
# volumes of this compose project, so it runs only where neither exists: never on a real server.
set -euo pipefail

cd "$(dirname "$0")/../.."
compose=(docker compose -f deploy/docker-compose.yml)
[[ ! -e .env ]] || { echo ".env exists: this is not a place for the test" >&2; exit 2; }
if docker volume ls -q | grep -q 'sinf-data$'; then echo "sinf-data exists" >&2; exit 2; fi

say() { echo; echo "=== $*"; }
in_app() { "${compose[@]}" exec -T app "$@"; }
healthy() {
  for _ in $(seq 1 60); do
    in_app node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && return 0
    sleep 1
  done
  echo "the site does not answer"; return 1
}
copy_now() { "${compose[@]}" exec -T backup /bin/sh /opt/backup/backup.sh once; }
# Renames the demo class while the site runs: the write is in the WAL, where `cat sinf.db` loses it.
rename_class() {
  in_app node -e "
    const D=require('/app/server/node_modules/better-sqlite3');
    const d=new D('/data/sinf.db'); d.prepare('update classes set name=? where id=?').run('$1','class-1a');"
}
class_name() {
  in_app node -e "
    const D=require('/app/server/node_modules/better-sqlite3');
    console.log(new D('/data/sinf.db').prepare('select name from classes where id=?').get('class-1a').name)"
}
expect() { [[ "$2" == "$3" ]] && echo "ok: $1" || { echo "FAILED: $1 — '$2', not '$3'"; exit 1; }; }

round() { # the class's name in this round
  healthy
  rename_class "$1"
  in_app sh -c "mkdir -p /data/files/ab /data/updates && echo 'work $1' > /data/files/ab/$1 && echo big > /data/updates/u.exe"
  copy_now
  expect "status is ok" "$(in_app cat /data/backup-status.json | grep -o '"ok":true')" '"ok":true'
  rename_class lost
  in_app rm "/data/files/ab/$1"
  ./deploy/restore.sh latest --yes
  healthy
  expect "the class is back" "$(class_name)" "$1"
  expect "the child's work is back" "$(in_app cat "/data/files/ab/$1")" "work $1"
  expect "the site can write" "$(rename_class "$1-again"; class_name)" "$1-again"
}

printf '%s\n' 'SESSION_SECRET=ci-secret-at-least-16-chars' 'DEMO_TEACHER_PASSWORD=ci-own-password' > .env

say "copies on the server itself"
"${compose[@]}" up -d --build app backup
round A1

say "copies in a storage"
# rclone speaking S3 over a plain folder: small, still published, and its files can be looked into.
docker run -d --name storage --network deploy_default -v ci-storage:/data \
  rclone/rclone:1.74 serve s3 --addr :9000 --auth-key sinf,sinf-storage-pass /data > /dev/null
docker exec storage mkdir -p /data/sinf # the bucket: a person makes it in the storage's own pages
printf '%s\n' 'BACKUP_S3_URL=http://storage:9000/sinf' 'BACKUP_S3_KEY=sinf' \
  'BACKUP_S3_SECRET=sinf-storage-pass' 'BACKUP_PASSWORD=ci-backup-password' >> .env
"${compose[@]}" up -d app backup
round B1

say "the whole server is lost: empty volumes, the same .env"
rename_class C1
copy_now
"${compose[@]}" down -v
./deploy/restore.sh latest --yes
healthy
expect "a new server has the data" "$(class_name)" C1

say "a mistake in the address is said soon, not after a quarter of an hour"
sed -i 's#^BACKUP_S3_URL=.*#BACKUP_S3_URL=http://storage:9000/no-such-bucket#' .env
"${compose[@]}" up -d backup
# The service itself tries as it starts; nobody has to ask it.
for _ in $(seq 1 45); do
  said=$(in_app cat /data/backup-status.json | grep -o 'no such bucket' || true)
  [[ -n "$said" ]] && break
  sleep 2
done
expect "the site says so within a minute and a half" "$said" 'no such bucket'
sed -i 's#^BACKUP_S3_URL=.*#BACKUP_S3_URL=http://storage:9000/sinf#' .env

say "the copies are encrypted, and another password does not open them"
expect "there are copies in the storage" "$(docker run --rm -v ci-storage:/data alpine sh -c 'ls /data/sinf/snapshots | wc -l' | sed 's/^0$/none/;s/^[1-9].*/some/')" some
found=0; docker run --rm -v ci-storage:/data alpine grep -rq class-1a /data || found=$?
expect "nothing readable in the storage" "$found" 1
sed -i 's/^BACKUP_PASSWORD=.*/BACKUP_PASSWORD=another/' .env
"${compose[@]}" up -d backup
if copy_now; then echo "FAILED: copied with another password"; exit 1; fi
expect "the site says so" "$(in_app cat /data/backup-status.json | grep -o 'does not open these copies')" 'does not open these copies'

echo; echo "backup test passed"
