#!/bin/sh
# From the repository root after npm run build. No published database port.
set -eu
test -f dist/diagnostics-release.json || { echo "Run npm run build first." >&2; exit 1; }
image=$(docker build -q -f tests/diagnostics/visits.Dockerfile ops/diagnostics)
container=$(docker run -d -p 127.0.0.1::80 \
  -v "$PWD/ops/diagnostics:/receiver:ro" \
  -v "$PWD/tests/diagnostics:/fixture:ro" \
  -e BUILD_RELEASE="$(node -p 'require("./dist/diagnostics-release.json").release')" \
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
