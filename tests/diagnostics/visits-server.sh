#!/bin/sh
# Disposable test container only.
set -eu
cd /receiver
aspg() { runuser -u postgres -- "$@"; }
aspg initdb -D /tmp/pg --auth-local=peer --auth-host=reject >/dev/null
aspg pg_ctl -D /tmp/pg -o "-c listen_addresses=''" -l /tmp/postgres.log -w start
aspg createuser --no-login neos_owner
for role in neos_reader neos_collector neos_expiry; do
  useradd --system "$role"
  aspg createuser --login "$role"
done
aspg createdb --owner=neos_owner neos_diagnostics
aspg psql -Xq -v ON_ERROR_STOP=1 -d neos_diagnostics -c 'SET ROLE neos_owner' -f schema.sql
mkdir /etc/neos-diagnostics
echo "$BUILD_RELEASE" > /etc/neos-diagnostics/releases
test -s /etc/neos-diagnostics/releases
install -d -o neos_collector -g www-data -m 750 /var/lib/neos-ingress
ln -s /var/lib/neos-ingress /run/neos-ingress
# Change only this process's wall clock, without a switch in the production binary.
echo '2026-12-31 15:59:59' > /tmp/clock
umask 007
runuser -u neos_collector -g www-data -- env TZ=UTC DONT_FAKE_MONOTONIC=1 \
  FAKETIME_TIMESTAMP_FILE=/tmp/clock FAKETIME_NO_CACHE=1 \
  LD_PRELOAD="$(echo /usr/lib/*/faketime/libfaketime.so.1)" neos-diagnostics serve &
umask 022
echo 'user www-data; events {} http { include /receiver/app.conf; }' > /tmp/nginx.conf
nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf
while [ ! -S /run/neos-ingress/http.sock ]; do sleep 0.1; done
touch /tmp/ready
wait
