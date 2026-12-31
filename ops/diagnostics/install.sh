#!/bin/sh
# Run as root from the staged directory on the dedicated Debian host.
set -eu
cd "$(dirname "$0")"
binary=target/release/neos-diagnostics
test -x "$binary" || { echo 'Stage the release binary before installing.' >&2; exit 1; }
# Choose a dedicated group that the existing diagnostics nginx can also use.
container_groups=$(docker exec neos-diagnostics cat /etc/group)
container_gid=$(echo "$container_groups" | awk -F: '$1=="neos_ingress"{print $3}')
host_gid=$(getent group neos_ingress | cut -d: -f3)
gid=${host_gid:-$container_gid}
if [ -z "$gid" ]; then
    gid=$( { getent group; echo "$container_groups"; } | awk -F: '
        {taken[$3]=1} END {for (i=999;i>=100;i--) if (!(i in taken)) {print i; exit}}')
fi
test -n "$gid" && [ -z "$container_gid" -o "$container_gid" = "$gid" ] || {
    echo 'No compatible diagnostics group ID' >&2; exit 1;
}
if echo "$container_groups" | awk -F: -v gid="$gid" '$3==gid && $1!="neos_ingress"{bad=1} END{exit !bad}'; then
    echo 'Diagnostics GID belongs to another container group' >&2; exit 1
fi
if [ -z "$host_gid" ]; then groupadd --gid "$gid" neos_ingress; fi
for role in neos_collector neos_reader neos_expiry neos_release; do
    if ! getent passwd "$role" >/dev/null; then
        useradd --system --no-create-home --shell /usr/sbin/nologin "$role"
    fi
done
aspg() { runuser -u postgres -- "$@"; }
for role in neos_owner neos_collector neos_reader neos_expiry; do
    if [ "$(aspg psql -XtAc "SELECT count(*) FROM pg_roles WHERE rolname='$role'")" = 0 ]; then
        if [ "$role" = neos_owner ]; then aspg createuser --no-login "$role"
        else aspg createuser --login "$role"; fi
    fi
done
if [ "$(aspg psql -XtAc "SELECT count(*) FROM pg_database WHERE datname='neos_diagnostics'")" = 0 ]; then
    aspg createdb --owner=neos_owner neos_diagnostics
fi
aspg psql -X -v ON_ERROR_STOP=1 -d neos_diagnostics -c 'SET ROLE neos_owner' -f - < schema.sql
install -d -m 755 /opt/neos-diagnostics /etc/neos-diagnostics
install -d -m 750 -o neos_collector -g neos_ingress /var/lib/neos-ingress
install -m 755 "$binary" /opt/neos-diagnostics/neos-diagnostics.new
mv -f /opt/neos-diagnostics/neos-diagnostics.new /opt/neos-diagnostics/neos-diagnostics
install -m 755 lookup visits /opt/neos-diagnostics/
touch /etc/neos-diagnostics/releases
chmod 644 /etc/neos-diagnostics/releases
install -m 644 neos-diagnostics*.service neos-diagnostics*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable neos-diagnostics.service neos-diagnostics-expiry.timer neos-diagnostics-release.timer
systemctl restart neos-diagnostics.service neos-diagnostics-expiry.timer neos-diagnostics-release.timer
systemctl start neos-diagnostics-expiry.service
# Remove the retired entry points only after switching the units.
rm -f /opt/neos-diagnostics/receiver.py /opt/neos-diagnostics/sync_release.py \
    /opt/neos-diagnostics/__pycache__/receiver.*.pyc /opt/neos-diagnostics/__pycache__/sync_release.*.pyc
