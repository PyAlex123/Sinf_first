#!/bin/sh
# Puts a copy back (ADR-038): `restore.sh <copy id | latest>`. The site must be stopped — run
# deploy/restore.sh on the server, which stops it and starts it again. What was there is moved to
# /data/before-restore-<time>, not deleted.
set -eu
. "$(dirname "$0")/lib.sh"
[ -n "${1:-}" ] || { echo "restore.sh <copy id | latest>"; exit 2; }
use_repository
take_turn
open_repository || { [ $? = 10 ] && echo 'there are no copies here'; exit 1; }

OUT="$BACKUPS/restore"
rm -rf "$OUT"
restic restore "$1" --host sinf --tag auto --target "$OUT"
db="$OUT$BACKUPS/work/sinf.db"
[ -f "$db" ] || { echo "no database in this copy"; exit 1; }
[ "$(sqlite3 "$db" 'PRAGMA quick_check')" = ok ] || { echo "the database in this copy is damaged"; exit 1; }

# Copied next to the data first: the exchange below is then only renames, and cannot stop halfway
# for want of space.
new="$DATA/restoring"
rm -rf "$new" && mkdir "$new"
cp "$db" "$new/sinf.db"
for dir in files screenshots assets; do
  if [ -d "$OUT$DATA/$dir" ]; then cp -R "$OUT$DATA/$dir" "$new/$dir"; fi
done

old="$DATA/before-restore-$(date -u +%Y%m%d-%H%M%S)"
mkdir "$old"
for name in sinf.db sinf.db-wal sinf.db-shm files screenshots assets; do
  if [ -e "$DATA/$name" ]; then mv "$DATA/$name" "$old/$name"; fi
done
for name in sinf.db files screenshots assets; do
  if [ -e "$new/$name" ]; then mv "$new/$name" "$DATA/$name"; fi
done
rm -rf "$new" "$OUT"
echo "restored; what was there before: $old"
