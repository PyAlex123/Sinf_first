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
