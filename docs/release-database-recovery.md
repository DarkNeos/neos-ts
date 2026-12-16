# Recovering from stale release database ranges

A Home Screen launch opens `/match`. The shared initialization task loads SQL.js
and both databases concurrently. WebKit can receive incompatible partial responses
at the same URL even with HTTP caching disabled. Repeating the same request can
leave a player without a usable database on every manual retry.

## Ownership and behavior

- Keep `pfetch` responsible for range offsets, byte counts, validators, timeouts
  and cancellation. A changed total, ETag or Last-Modified rejects the entire
  assembly. No bytes from that attempt can enter the replacement.
- In `cachedBinary`, only a release database version conflict triggers one
  additional GET per initialization attempt. Callers without a validator keep
  the version error and skip this GET. Use a fresh query parameter, keep
  existing parameters, omit Range and retain the signal and `no-store`. Keep
  the canonical IndexedDB key and expiry policy. Normal ranges, prerelease
  versioning and unrelated downloads need no extra request.
- Require a complete HTTP response and validate the SQLite file before saving.
  A valid signature alone cannot rule out a truncated file. For this extra GET,
  require HTTP 200 without Content-Range. Use the same SQL.js promise as
  initialization to open a temporary database, check that page size times page
  count matches the body, run SQLite quick_check and read a joined card row
  using the fields required by the deck editor’s default search.
  Close the temporary handle even if validation fails. This work only runs on
  recovery. It does not trust either of the conflicting totals or depend on a
  compressed response's Content-Length.
- Preserve any older complete cache and retain the original field-specific
  diagnostic if recovery fails without a cache. Cancellation stops the attempt.
- SQLite initialization still publishes both databases together. The layout
  waits for pending tasks, completes progress only on success and offers the
  existing banner and account menu retries when necessary. No changes to UI,
  routing, protocol or the shared live and replay consumers are needed.

## Verification

Start from an empty cache in an iOS Home Screen installation. Serve an old first
range and a new second range on every attempt. Compare repeated failures on main
with automatic recovery on the same page. Vary each validator independently and
record requests, response metadata, the stored SHA-256 and deck search results.
Exercise a failed or truncated replacement, both manual retry paths, cancellation,
stale cache preservation and the unchanged successful range path.
