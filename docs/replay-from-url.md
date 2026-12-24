# Play a replay from an HTTPS link

A shared replay should open on the board without requiring the recipient to
save the file or visit the lobby. Build the link by encoding the entire
direct URL once, including its query string.

```ts
const link = "/replay?" + new URLSearchParams({ url: directUrl });
```

## Request and playback

- The lazy route runs inside the normal application layout. Read the outer
  query with URLSearchParams once. Require an absolute HTTPS URL with a host
  and no embedded credentials before fetching. Keep encoded path and query
  characters intact. Names and MIME types are unreliable for signed links.
- Fetch the direct resource in the browser, without credentials, redirects,
  or a referrer. Cross-origin hosts must allow the site origin through CORS.
  Reject unsuccessful responses before reading any replay data. Do not log
  the link or forward its query to the duel.
- Bound automatic downloads to 32 MiB, enough for the 16 MiB YRP body
  plus headers and larger multi-game YRP3D files. Reject oversized declared
  lengths and stop the stream if decoded bytes exceed the same limit.
  The local file picker retains its existing format-specific checks.
- Use the existing replay adapter with a separate import session so a shared
  file cannot replace the lobby selection or leave a started flag there.
  The adapter waits for application resources, reconstructs YRP/YRP2 in the
  local engine or reads YRP3D records, and starts the shared replay stream.
  Replace the entry in history with /duel only once playback is ready.
  Live sessions, replay rules, and local file selection stay unchanged.
- The route owns one abort signal per visit. Cancel on navigation, including
  while a lazy destination loads, and on unmount. The signal covers the
  response body, import, and pending connection. Ignore late progress,
  failures and completions. Offer a return to /match throughout. Distinguish
  invalid links, download failures (including CORS), and import failures
  without exposing raw browser or parser errors.

## Verification

Unit tests cover invalid URLs and preservation of signed parameters. Open
fresh pages in Chrome for all three formats, check visible cards and advancing
playback, and compare HTTP 200 responses with and without CORS permission.
Exercise HTTP and network errors, damaged bytes, leaving during download and
import, and local file playback from the lobby. Check the status and return
action in Safari on a phone-sized viewport.
