# Player diagnostics

A player can copy a case ID from a failed page or a disconnected duel. Home and lobby provide a seven-day local history under Help and feedback. An internal operator can look up that ID and see the build, page, error category and last applied live phase. A replay uses a fresh page ID. A browser that closes before delivery can leave an incomplete timeline.

## Ownership and delivery order

1. Install the receiver on the diagnostics host, behind the existing HTTPS virtual host. Keep PostgreSQL and its read-only lookup on local Unix sockets. Verify an actual commit and duplicate delivery from the public endpoint before enabling the browser sender.
2. Bind a page case to the outlet displayed by the route veil. Use the current live connection for duel errors and mint a separate case for each connection attempt. Classify route loading, script and connection failures at their own entry points. Record phases after the live state changes. Save the same ID before any redirect.
3. Browser delivery is asynchronous and bounded. Only enum values, a registered release, a random UUID, event sequence numbers and numeric duel state cross the network. Suppress cookies, referrers and request logging. The receiver rejects unknown keys and commits the whole validated batch before replying. A unique case and sequence pair makes retries idempotent.
4. A read-only database view hides events older than seven days. A daily timer deletes expired rows. Keep database roles separate for collection, lookup and expiration. No browser endpoint provides lookup access.

## Acceptance

Exercise public preflight, POST, duplicate delivery, independent database lookup and expiration. Use a production browser build to trigger controlled errors in the lobby, deck editor, live duel and replay. Compare the copied or recovered ID with committed events and check the previous live phase. Run the repository type, lint, build and browser checks on the reviewed change.

## Operations

The public endpoint is `https://neos-diagnostics.moecube.com:444/v1/events`. The source allowlist contains the two origins published in the project README. An approved browser origin can POST JSON and preflight with OPTIONS. Each body contains one UUIDv4, a registered release and 1–20 events. The maximum body size is 16 KiB. The receiver commits under a per-case transaction lock, limiting new rows to 12 regular events and five errors per rolling minute. The ingress also limits aggregate requests. Errors contain an enumerated kind. Optional stack frames are omitted in this implementation.

On the dedicated Debian 13 host install `postgresql-17`, `python3-psycopg2` and `gunicorn`. Check that the cluster listens on localhost and uses local peer authentication. Run `sh ops/diagnostics/install.sh` as root. This establishes the database, dedicated roles, receiver and timers. The receiver's OS identity can execute the insertion function. The reader can select the seven-day view. The expiration identity can execute the expiration function. The PostgreSQL server sets the reception time. The daily UTC timer removes expired rows. The dedicated installation has WAL archiving off. Operators enabling snapshots or archived WAL must limit recoverable copies to the additional seven days in the original retention design.

Mount `/var/lib/neos-ingress` read-only at `/run/neos-ingress` inside the existing diagnostics nginx service and install [its server configuration](../ops/diagnostics/app.conf). Keep the previous configuration available for rollback. On the upstream diagnostics virtual host disable the access and error logs, disable caching, and set the client body limit to 16 KiB. Validate both nginx configurations before applying them. The existing TLS virtual host forwards only event submissions for collection. The health check remains at `/healthz`. A rollback can restore the prior virtual host, app configuration and container mounts while leaving existing rows available to maintainers.

Each Vite build emits `diagnostics-release.json`. Archive it with the build artifacts. The release timer checks the team's HTTPS site every minute and admits IDs found in the published manifest. The public manifest contains only the random release ID. The team's GitLab build job associates its restricted artifact with the source commit. Operators can read the manifest from that job to resolve the ID. Previous releases expire seven days after the last successful observation. For a predeployment test or an independently distributed build, add the exact build's release ID on its own line in `/etc/neos-diagnostics/releases`. Remove that entry when retiring it. The browser retries temporary errors for up to five minutes using the same sequence numbers.

An authorized maintainer on the host runs `/opt/neos-diagnostics/lookup CASE_UUID`. The command switches to the peer-authenticated read-only role, binds the UUID and prints newest sequence first in UTC. A duplicate submission keeps the original row and timestamp.

## Reproducing the checks

Run the receiver unit suite on Debian with `cd ops/diagnostics && python3 -m unittest test_receiver`. To exercise the browser, build with `npm run build:prod`, then run `node tests/diagnostics/browser.mjs` from the repository root. The harness serves the built assets to a fresh Chrome profile under the site origin. It uses controlled resource and duel-protocol fixtures, injects faults into the displayed route and exercises the clipboard, history menu and replay importer. Set `NEOS_DIAGNOSTICS_LIVE=1` after registering this build to send synthetic events to the real collector. The harness prints the case IDs for the internal lookup. `NEOS_DIAGNOSTICS_EVIDENCE` selects an output directory for screenshots and a JSON case list. If local resolution requires an override, `NEOS_DIAGNOSTICS_EDGE` can specify the public IPv4 address returned by DNS for the receiver. Chrome verifies its certificate for the original hostname.
