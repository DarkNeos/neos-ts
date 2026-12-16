# Recovering from inconsistent card database ranges

## Failure and evidence

The home screen shortcut and Safari run the same layout loader. On a cold
start it calls `initializeApp`, then SQLite initialization downloads both
databases through `cachedBinary` and `pfetch`. A download spanning a resource
update can receive different totals, ETags or Last-Modified values. The
reported message comes from rejecting the second or a later range before
assembly. A slow transfer increases the window for a change.

The five lobby diagnostics identify failed attempts but contain neither the
URL nor the validators. They cannot distinguish an origin update, different
edge responses or stale client data. The release database exceeds one range
and its responses can be fresh for 48 hours. Retrying resets the in-flight
promises and starts at byte zero, but used the same URL with the browser's
default cache policy. That permits the same stale data to be served again.
In an iOS 26.5 Safari reproduction, two cacheable 206 responses with different
ETags caused this exact failure on the baseline. After the server stabilized,
tapping Reload resources produced the error again without any network request.
A network that keeps returning inconsistent data also causes repeated failures.
The prerelease version promise only pins the separate prerelease pair.

## Behavior and ownership

* Keep the existing 24-hour IndexedDB policy, version keys and last complete
  fallback. When a database needs the network, use `cache: "no-store"` for
  the whole download, including every range and any whole-file fallback.
  Leave replay script requests unchanged. Continue to reject mixed versions
  and malformed segments before validation or persistence. Do not loop on a
  mismatch or add another full transfer to a slow connection.
* Wait for the other SQLite inputs to settle on failure. Their progress and
  cache writes must finish before a new attempt starts. Keep sharing pending
  initialization work and reuse completed resources. Only successful
  initialization sets readiness.
* Keep dismissal separate from the error and the diagnostic ID. Dismissal
  hides this failure and exposes Reload resources in the account menu, also
  available without signing in. Starting another attempt clears dismissal.
  A new failure can therefore be shown even with the same message and case
  ID. A room join that fails during initialization ends before opening a
  socket. Clear the pending connection so that the same resource error
  does not reappear as a transport failure. Independent connection notices
  retain their own controls and visibility across dismissal and retry.
  While offline, show only the network notice and its actions. On return,
  restore the pending resource notice unless it was already dismissed.

## Diagnostics

Keep the existing resource_error event and classify a failed database
download by database and first mismatched field. For example,
`cdb_release_etag` identifies an ETag mismatch in the release database.
Never include a URL, response header value, raw exception or card data.
Allow these six fixed kinds only on resource errors. If an older receiver
rejects a kind with HTTP 400, retry as the original generic Error with the
same case ID and sequence. Other permanent errors keep their existing
delivery policy. No storage migration is needed.

## Verification

Exercise changes of total length, ETag and Last-Modified, late parallel
downloads, and the normal retry path. Use Chrome to check the exact ranges,
cache contents, diagnostic copy, dismissal, a new failure and both routes to
recovery. On iOS install the preview from Safari, launch it from the home
screen with slow inconsistent ranges, restore stable responses, and search
the deck editor for a known card without refreshing. Check both portrait
and landscape controls. Run type, lint, unit and build checks.
