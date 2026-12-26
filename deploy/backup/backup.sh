#!/bin/sh
# Copies the site's data (ADR-038): `loop` — every 15 minutes to the storage, once a day to this
# server while there is no storage; `once` — one copy now; `list` — what copies there are.
set -u
. "$(dirname "$0")/lib.sh"
WORK="$BACKUPS/work"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# What /admin shows. The last good copy's time outlives later failures.
say_status() { # ok|failed, message
  last=$(sed -n 's/.*"lastOkAt":"\([^"]*\)".*/\1/p' "$STATUS" 2>/dev/null)
  [ "$1" = ok ] && last=$(now)
  message=$(printf '%s' "$2" | tr -d '"\\\000-\037' | cut -c1-300)
  printf '{"ok":%s,"at":"%s","lastOkAt":%s,"place":"%s","error":%s}\n' \
    "$([ "$1" = ok ] && echo true || echo false)" "$(now)" \
    "$([ -n "$last" ] && echo "\"$last\"" || echo null)" "${PLACE:-server}" \
    "$([ "$1" = ok ] && echo null || echo "\"$message\"")" > "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"
}

copy() {
  # The database first, then the files: every file the copied database names is copied after it.
  rm -rf "$WORK" && mkdir -p "$WORK" || return 1
  # SQLite's own backup, not `cat`: a running database keeps its latest writes in another file.
  sqlite3 -cmd '.timeout 20000' "$DATA/sinf.db" ".backup '$WORK/sinf.db'" || return 1
  [ "$(sqlite3 "$WORK/sinf.db" 'PRAGMA quick_check')" = ok ] || { echo 'the copy is damaged'; return 1; }

  if ! found=$(restic cat config 2>&1); then
    # Another password is not an empty storage: say so instead of trying to make a new one there.
    case "$found" in *"wrong password"*) echo 'BACKUP_PASSWORD does not open these copies'; return 1 ;; esac
    restic init || return 1
  fi
  # A copy cut short by a restart leaves its lock; this takes away only the stale ones.
  restic unlock --quiet || return 1
  # Windows installers (updates/) are not copied: they are large and can be uploaded again.
  set -- "$WORK/sinf.db"
  for dir in files screenshots assets; do
    if [ -d "$DATA/$dir" ]; then set -- "$@" "$DATA/$dir"; fi
  done
  restic backup --quiet --host sinf --tag auto --exclude "$DATA/files/tmp" "$@" || return 1
  rm -rf "$WORK"
}

# Once a day: old copies go. The oldest is four weeks old, so work deleted on the site by the
# school's rule is gone from the copies within a month too.
tidy() {
  day=$(date -u +%F)
  [ "$(cat "$BACKUPS/tidied" 2>/dev/null)" = "$day" ] && return 0
  restic forget --quiet --host sinf --tag auto --group-by host \
    --keep-within-hourly 2d --keep-daily 14 --keep-weekly 4 --prune || return 1
  restic check --quiet || return 1
  echo "$day" > "$BACKUPS/tidied"
}

once() {
  if ! problem=$(use_repository 2>&1); then
    use_repository > /dev/null 2>&1
    say_status failed "$problem"
    echo "backup: $problem"
    return 1
  fi
  use_repository
  if ! { copy && tidy; } > "$BACKUPS/last.log" 2>&1; then
    say_status failed "$(tail -n 3 "$BACKUPS/last.log")"
    echo "backup: failed"
    cat "$BACKUPS/last.log"
    return 1
  fi
  say_status ok ''
  echo "backup: $(now) copied to $PLACE"
}

case "${1:-loop}" in
  once) once ;;
  list)
    use_repository || exit 1
    restic snapshots --host sinf --tag auto
    ;;
  loop)
    trap 'exit 0' TERM INT
    while true; do
      if [ -f "$DATA/sinf.db" ]; then
        once
        if [ -n "${BACKUP_S3_URL:-}" ]; then pause=900; else pause=86400; fi
      else
        pause=30 # the site is starting for the first time
      fi
      sleep "$pause" &
      wait $!
    done
    ;;
  *) echo "backup.sh loop | once | list"; exit 2 ;;
esac
