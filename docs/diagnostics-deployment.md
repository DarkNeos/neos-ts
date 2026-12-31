# Player diagnostics

A player can copy a case ID from a failed page or a disconnected duel. Home and lobby provide a seven-day local history under Help and feedback. An internal operator can look up that ID and see the build, page, error category and last applied live phase. A replay uses a fresh page ID. A browser that closes before delivery can leave an incomplete timeline.

## Ownership and delivery order

1. Install the receiver on the diagnostics host, behind the existing HTTPS virtual host. Keep PostgreSQL and its read-only lookup on local Unix sockets. Verify an actual commit and duplicate delivery from the public endpoint before enabling the browser sender.
2. Bind a page case to the outlet displayed by the route veil. Use the current live connection for duel errors and mint a separate case for each connection attempt. Classify route loading, script and connection failures at their own entry points. Record phases after the live state changes. Save the same ID before any redirect.
3. Browser delivery is asynchronous and bounded. Only enum values, a registered release, a random UUID, event sequence numbers and numeric duel state cross the network. Suppress cookies, referrers and request logging. The receiver rejects unknown keys and commits the whole validated batch before replying. A unique case and sequence pair makes retries idempotent.
4. A read-only database view hides events older than seven days. A daily timer deletes expired rows. Keep database roles separate for collection, lookup and expiration. No browser endpoint provides lookup access.

## Rust service design

One Cargo binary has two entry points. The collector runs Axum on Tokio
behind nginx, on the existing group-restricted Unix socket. It validates
the origin, body size and exact JSON fields before using tokio-postgres
over the local peer-authenticated socket. Each request commits one existing
database function call. Bound the number and duration of database operations
so a blocked write cannot accumulate unbounded work. Emit aggregate status
counts only. Both routes retain the same CORS and retry contract.
[Visit statistics](visit-stats.md) have no dependency on release tracking.

The separate release timer runs the same binary as the release user. Fetch
only the configured HTTPS manifest with a time and size limit and no
redirects. Atomically replace the existing JSON state after validation.
Keep the existing database, reader scripts, expiry job and release history.
Exercise old and new payloads, duplicate keys and retries, release expiry,
midnight and storage failures with Cargo tests and a disposable Linux
stack running nginx, the compiled binary, PostgreSQL 17 and Chrome.

## Acceptance

Exercise public preflight, POST, duplicate delivery, independent database lookup and expiration. Use a production browser build to trigger controlled errors in the lobby, deck editor, live duel and replay. Compare the copied or recovered ID with committed events and check the previous live phase. Run the repository type, lint, build and browser checks on the reviewed change.

## Operations

The public endpoint is `https://neos-diagnostics.moecube.com:444/v1/events`. The source allowlist contains the two origins published in the project README. An approved browser origin can POST JSON and preflight with OPTIONS. Each body contains one UUIDv4, a registered release and 1–20 events. The maximum body size is 16 KiB. The receiver commits under a per-case transaction lock, limiting new rows to 12 regular events and five errors per rolling minute. The ingress also limits aggregate requests. Errors contain an enumerated kind. Optional stack frames are omitted in this implementation.

For database range mismatches, deploy the updated receiver allowlist before
the browser build to see the new `resource_error` categories in lookup.
The `error_kind` combines `cdb_release` or `cdb_prerelease` with the first
mismatch in validation order (`_length`, `_etag`, `_last_modified`).
It identifies a change, including a missing validator, without exposing
the response values. A receiver that returns HTTP 400 for a new kind gets
a retry with the original generic `Error` and the same sequence number.

Build the receiver on a trusted Linux builder matching the Debian 13
host architecture and libc. Use stable Rust with Cargo and a C toolchain.
Run these commands from the repository root.

```sh
cd ops/diagnostics
cargo test --locked
cargo build --release --locked
```

Stage the files in `ops/diagnostics` with the executable at
`target/release/neos-diagnostics` relative to that directory. The service
host needs PostgreSQL 17 and the existing nginx container. Check that the
cluster listens on localhost and uses peer authentication via
`/var/run/postgresql`. Run `sh ops/diagnostics/install.sh` as root from the
staged repository root. The installer replaces both entry points and removes
the retired scripts. It preserves the manual allowlist and the last seen
release times. Check the units and timers with
`systemctl status 'neos-diagnostics*'`. Test a registered build in an isolated environment.
The receiver permits up to four concurrent writes per endpoint and returns
503 on saturation or a database timeout. A stalled connection closes when
the five-second request deadline expires, even if the database cannot respond
to its own two-second statement timeout. Only the release unit needs network
access to the public site.

The installer checks the existing diagnostics nginx container and selects a dedicated numeric group available on both sides before changing any service. This establishes the database, dedicated roles, receiver and timers. The collector can execute the two insertion functions. The reader can select the seven-day view and daily totals. The expiration identity can execute the expiration function. The PostgreSQL server sets the reception time. The daily UTC timer removes expired rows. The dedicated installation has WAL archiving off. Operators enabling snapshots or archived WAL must limit recoverable copies to the additional seven days in the original retention design.

Mount `/var/lib/neos-ingress` read-only at `/run/neos-ingress` inside the existing diagnostics nginx service. Bind the executable [worker group setup](../ops/diagnostics/25-neos-ingress.sh) at `/docker-entrypoint.d/25-neos-ingress.sh` read-only and install [its server configuration](../ops/diagnostics/app.conf). Keep the previous configuration available for rollback. On the upstream diagnostics virtual host disable the access and error logs, disable caching, and set the client body limit to 16 KiB. Validate both nginx configurations before applying them. The existing TLS virtual host forwards only the exact event and visit submission paths for collection. The health check remains at `/healthz`. A rollback can restore the prior virtual host, app configuration and container mounts while leaving existing rows available to maintainers.

Each Vite build emits `diagnostics-release.json`. Archive it with the build artifacts. The release timer checks the team's HTTPS site every minute and admits IDs found in the published manifest. The public manifest contains only the random release ID. The team's GitLab build job associates its restricted artifact with the source commit. Operators can read the manifest from that job to resolve the ID. Previous releases expire seven days after the last successful observation. For a predeployment test or an independently distributed build, add the exact build's release ID on its own line in `/etc/neos-diagnostics/releases`. Remove that entry when retiring it. The browser retries temporary errors for up to five minutes using the same sequence numbers. A bounded tab-local outbox preserves the allowlisted fatal error envelope through an automatic redirect, including while a newly published build is waiting for registration. Success, permanent rejection or expiration clears the entry. When tab storage is unavailable delivery is limited to the current document. A resource initialization failure also shows a copyable case ID in the resource retry notice.

An authorized maintainer on the host runs `/opt/neos-diagnostics/lookup CASE_UUID`. The command switches to the peer-authenticated read-only role, binds the UUID and prints newest sequence first in UTC. A duplicate submission keeps the original row and timestamp.

## Reproducing the checks

Run `cargo test --locked --manifest-path ops/diagnostics/Cargo.toml` for receiver validation. Run `sh tests/diagnostics/visits.sh` after the site build for an isolated end-to-end test of both endpoints. To exercise the browser, build with `npm run build:prod`, then run `node tests/diagnostics/browser.mjs` from the repository root. The harness serves the built assets to a fresh Chrome profile under the site origin. It uses controlled resource and duel-protocol fixtures, injects faults into the displayed route and exercises the clipboard, history menu and replay importer. Set `NEOS_DIAGNOSTICS_LIVE=1` after registering this build to send synthetic events to the real collector. To exercise the registration window, start with an unregistered build and set `NEOS_DIAGNOSTICS_FRESH_RELEASE=1` as well as the evidence directory. Register that release when the harness prints its post-redirect readiness message. The harness verifies that the recovered event keeps its original sequence. The harness prints the case IDs for the internal lookup. `NEOS_DIAGNOSTICS_EVIDENCE` selects an output directory for screenshots and a JSON case list. If local resolution requires an override, `NEOS_DIAGNOSTICS_EDGE` can specify the public IPv4 address returned by DNS for the receiver. Chrome verifies its certificate for the original hostname.

## Daily visits

The same TLS host and socket also accept `/v1/visits`. Forward that exact
path when installing the updated receiver. See [daily site visits](visit-stats.md)
for deployment order, data boundaries and the local read-only `visits` command.
