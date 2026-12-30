#!/bin/sh
# Disposable test container only.
set -eu
cd /receiver
export PYTHONDONTWRITEBYTECODE=1
python3 -m unittest test_receiver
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
python3 -c 'import json; print(json.load(open("/build.json"))["release"])' > /etc/neos-diagnostics/releases
install -d -o neos_collector -g www-data -m 750 /run/neos-ingress
# Freeze only the fixture receiver clock. Production has no test header or switch.
cat >/tmp/fixture.py <<'PY'
import receiver
from datetime import datetime
from pathlib import Path

class Clock(datetime):
    @classmethod
    def now(cls, tz):
        return cls.fromisoformat(Path("/tmp/clock").read_text().strip()).astimezone(tz)

receiver.datetime = Clock
application = receiver.application
PY
echo '2026-12-31T15:59:59Z' > /tmp/clock
runuser -u neos_collector -g www-data -- gunicorn --workers 2 --pythonpath /tmp \
  --bind unix:/run/neos-ingress/http.sock --umask 7 fixture:application &
echo 'user www-data; events {} http { include /receiver/app.conf; }' > /tmp/nginx.conf
nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf
while [ ! -S /run/neos-ingress/http.sock ]; do sleep 0.1; done
touch /tmp/ready
wait
