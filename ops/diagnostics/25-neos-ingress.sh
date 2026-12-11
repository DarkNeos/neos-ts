#!/bin/sh
# Runs inside the dedicated Alpine nginx container before its workers start.
set -eu
gid=$(stat -c %g /run/neos-ingress)
if ! grep -q "^neos_ingress:[^:]*:$gid:" /etc/group; then
    addgroup -g "$gid" neos_ingress
fi
if ! id -nG nginx | tr ' ' '\n' | grep -qx neos_ingress; then
    addgroup nginx neos_ingress
fi
