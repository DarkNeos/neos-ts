#!/bin/sh
# Match Playwright's stable Chrome channel. GoogleUpdater inherits stdout
# and stderr long after Chrome exits. Leave the DevTools pipes (3/4) intact.
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [ ! -x "$chrome" ]; then
  echo "Chrome executable missing at $chrome" >&2
  exit 1
fi
exec "$chrome" "$@" >/dev/null 2>&1
