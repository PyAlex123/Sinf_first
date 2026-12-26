# Copies of the site's database and files (stage 12, Z3; ADR-038): restic encrypts them and keeps
# them in any S3-compatible storage, or in a volume of this server while no storage is set.
FROM restic/restic:0.18.1
RUN apk add --no-cache sqlite \
  # The same user as the site's: a file made in /data by another one would stop the site.
  && mkdir -p /backups /data && chown 1000:1000 /backups /data
COPY backup.sh restore.sh lib.sh /opt/backup/
USER 1000:1000
ENV HOME=/tmp
VOLUME ["/backups"]
ENTRYPOINT ["/bin/sh"]
CMD ["/opt/backup/backup.sh", "loop"]
