# Daily site visits

Operators need two site-wide totals without reconstructing anyone's activity
from error reports. A page view (PV) is one displayed Neos page. Daily UV
counts distinct browser profiles per site origin, so one player can count
more than once. A Beijing day starts at 00:00 UTC+08:00, including for players
in other time zones.

## What counts

The page observer mounts inside the successful outlet of the route veil
and on the standalone agent guide. A fresh document, refresh or change of
displayed section counts once, including back and forward navigation.
A prerender counts only upon activation. Restoring a document from the
back/forward cache also counts. For a traversal across several history
entries, the browser can restore the old document before selecting a new
section. Wait until after the history event to count a same-section restore.
A different section counts itself on mount. The old outlet can stay
mounted during a transition. Pending destinations, dialogs, URL
parameters, trailing slashes, state replacements and rerenders add nothing.

On each view the browser determines the Beijing date and atomically reuses
or creates a random UUIDv4 for that date in a dedicated IndexedDB store.
During the first minute it can also retain yesterday's key for an in-flight
view. The next transaction outside that window drops the old key. A read-write
transaction serializes first visits from multiple tabs. Each view has its own
independent random event ID. Delivery runs outside navigation and duel
processing. One short retry reuses the original body. Blocked storage, a
closed tab, clock skew or failed delivery can cause undercounts. Clearing
site data can create an additional UV.

## Collection and retention

Only the published origins submit to
`https://neos-diagnostics.moecube.com:444/v1/visits`, resolved against the
configured diagnostics endpoint. POST JSON contains only `day` (YYYY-MM-DD),
`event_id` and `visitor_id`. No route, URL, timestamp, account, case ID,
device information or duel data is needed. Omit credentials and referrers.
Keep request logs off on both proxies. The receiver checks the submitted
date against Beijing time and allows the previous day during the first
minute for deliveries across midnight. Submissions are best effort.
Origin checks and rate limits cannot establish that a visitor is human.

Use the existing host, TLS virtual host, Rust receiver and PostgreSQL roles.
Separate uniqueness tables hold event IDs and visitor IDs. Neither the
collector nor the reader can select the keys. Only an unseen event can
increment PV. Its visitor increments UV only on the first insert for that
day. Committing both counts together means a privileged database owner
can correlate the two inserts for a first visit through PostgreSQL transaction
metadata until the keys expire. The reader exposes only the daily totals.
The daily expiry job discards deduplication keys for closed days after the
grace period. Only the day and two totals remain. Diagnostic submissions,
release checks, seven-day history and lookup by case ID remain independent.

## Installation and read-only lookup

Follow [diagnostics deployment](diagnostics-deployment.md). Apply the schema
and receiver before releasing the client. Forward the additional exact
`/v1/visits` path through the same upstream TLS proxy with the same no-log,
no-cache settings and OPTIONS/POST handling. Install the updated nginx
configuration and check both configurations before reloading. Keep the
previous configs for rollback. Removing the new route stops collection
without affecting diagnostic lookup or existing totals.

An authorized operator on the host can query one day through the local
peer-authenticated reader. There is no public query route.

```sh
/opt/neos-diagnostics/visits 2026-12-30
```

Example CSV for six page views from two browser profiles

```csv
day,pv,uv
2026-12-30,6,2
```

A day without visits returns zero for both counts. The current day is
partial. The reader can only see aggregates for visits.

## Verification

Use an isolated PostgreSQL database, a local receiver and Chrome with the
built app. Intercept both production URLs before any traffic leaves the
fixture. Verify 4/1 after home, lobby, editor and refresh, unchanged counts
after a dialog and duplicate, 5/1 in another tab, 6/2 in a new profile and
1/1 on the next day. Check history traversal, concurrent first visits and
the midnight boundary. Fail visit delivery while exercising a duel prompt,
then look up its case ID. Check strict validation, reader permissions and
expiry independently.

Run `npm run test:unit`, `npm run build`, then `sh tests/diagnostics/visits.sh`
from the repository root with Docker and Google Chrome installed. The
integration test starts its own Debian container with nginx, the Rust binary
and PostgreSQL 17. It mounts the checkout inputs read-only and publishes
only nginx on a random loopback port. The fixture controls the receiver's
clock with libfaketime and the browser clock with Playwright. It revokes
only the test collector's visit privilege to exercise a 503. It stops the
container on exit. Run `node tests/diagnostics/browser.mjs` with the live flag
unset to check the original diagnostic flows locally.
