#!/bin/sh
# From the repository root after npm run build. No published database port.
set -eu
test -f dist/diagnostics-release.json || { echo "Run npm run build first." >&2; exit 1; }
image=$(docker build -q - <<'DOCKER'
FROM postgres:17
RUN apt-get update && apt-get install -y --no-install-recommends python3-psycopg2 gunicorn nginx && rm -rf /var/lib/apt/lists/*
DOCKER
)
container=$(docker run -d -p 127.0.0.1::80 \
  -v "$PWD/ops/diagnostics:/receiver:ro" \
  -v "$PWD/tests/diagnostics:/fixture:ro" \
  -v "$PWD/dist/diagnostics-release.json:/build.json:ro" \
  --entrypoint sh "$image" /fixture/visits-server.sh)
trap 'docker rm -fv "$container" >/dev/null' EXIT
for attempt in $(seq 1 60); do
  if docker exec "$container" test -f /tmp/ready; then break; fi
  [ "$(docker inspect -f '{{.State.Running}}' "$container")" = true ] || break
  sleep 1
done
docker logs "$container"
docker exec "$container" test -f /tmp/ready
node tests/diagnostics/visits.mjs "$container"
