# Shared by backup.sh and restore.sh: where the data and the copies are (ADR-038). Plain sh.
DATA="${DATA:-/data}"
BACKUPS="${BACKUPS:-/backups}"
STATUS="$DATA/backup-status.json"

# Sets RESTIC_* from .env's BACKUP_*; prints what is wrong and fails when the settings are halfway.
use_repository() {
  if [ -n "${BACKUP_S3_URL:-}" ]; then
    PLACE=s3
    if [ -z "${BACKUP_S3_KEY:-}" ] || [ -z "${BACKUP_S3_SECRET:-}" ]; then
      echo "BACKUP_S3_KEY or BACKUP_S3_SECRET is empty"
      return 1
    fi
    # The copies hold children's names and work: outside this server only encrypted.
    if [ -z "${BACKUP_PASSWORD:-}" ]; then
      echo "BACKUP_PASSWORD is empty"
      return 1
    fi
    export AWS_ACCESS_KEY_ID="$BACKUP_S3_KEY" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET"
    export RESTIC_REPOSITORY="s3:$BACKUP_S3_URL" RESTIC_PASSWORD="$BACKUP_PASSWORD"
  else
    PLACE=server
    # On this very server, next to the data itself, a password protects nothing: a fixed one will do.
    export RESTIC_REPOSITORY="$BACKUPS/restic" RESTIC_PASSWORD=local-copies-on-this-server
  fi
  export RESTIC_CACHE_DIR="$BACKUPS/cache"
}

# One at a time: a copy by the clock and one by hand (or a restore) use the same working folder, and
# two that begin in an empty storage would each make it anew and spoil it for good.
take_turn() {
  exec 9> "$BACKUPS/lock" && flock 9 || { echo 'cannot take turns: no lock'; exit 1; }
}

# Is there a set of copies at the repository, and does it open? 0 — yes; 10 — none yet; 1 — no, and
# it says why. restic by itself goes on trying a storage that does not answer for a quarter of an
# hour without a word, and a mistake in the address would look like a copy being made.
open_repository() {
  found=$(timeout "${STORAGE_WAIT:-60}" restic cat config 2>&1) && return 0
  code=$?
  # Cut short by our own wait. The code differs between `timeout`s, what restic says does not.
  case "$found" in *'signal terminated'* | *'context canceled'*) code=124 ;; esac
  case $code in
    10) return 10 ;;
    12) echo 'BACKUP_PASSWORD does not open these copies' ;;
    124 | 143) echo 'the storage does not answer, or it has no such bucket, or the key is wrong: check BACKUP_S3_*' ;;
    *) printf '%s\n' "$found" | grep -m 1 '^Fatal' || printf '%s\n' "$found" | tail -n 1 ;;
  esac
  return 1
}
