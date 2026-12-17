# Local replays use MyCard competitive scripts

A YRP records inputs against a particular sequence of questions. Neos used to
download the KoishiPro bundle and edit selected Lua files for old recordings.
That cannot reproduce a server-wide procedure change. It also makes a comparison
depend on the card and the failure history. The lobby and the inspection tool
should both run the competitive rules as published.

## Script source and precedence

Build a single ZIP from the [official MyCard scripts](https://github.com/mycard/ygopro-scripts/tree/master)
and the latest successful [server_rc artifact](https://code.moenext.com/mycard/pre-release-database-cdb/-/blob/master/.gitlab-ci.yml).
The latter carries the server's selected changes from ygopro-scripts-888/master
and its own prerelease scripts. The general client package omits these changes.
Use only Lua files from the two script roots, in that order. Keep the paths
and bytes from the overlay for any collisions. Reject a missing or malformed
input. Never switch to a different ruleset when the download fails.

Publish the result with the Vite build. This avoids browser CORS restrictions
on the source archives. A changed ZIP gets a new URL. The browser keeps one cached bundle and
only reuses it for the same URL, including on network failures. Development prepares
the same bundle on demand. Only local YRP playback fetches it. An existing
script in this bundle takes priority over a separate prerelease file.
A missing prerelease dependency can still be downloaded and the duel restarted
with the same seed. A rejected response or early termination remains an
explicit import error. No history selection or per-card retry is performed.
Live play, deck extraction, YRP3D and the board comparison rules stay unchanged.

## Verification

Use synthetic archives to check precedence, unmodified Lua bytes, directory
handling and broken inputs. Verify the package against the public sources.
Use the same packager for the CLI and inspect a fresh import in Chrome.
Check that 17518 goes past its former failed selection, and that incompatible
recordings still report a mismatch. The diagnostic path must preserve any
earlier field difference and any separate rendering failure.
