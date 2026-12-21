# Compressed release database

On a cold /match visit or after the 24-hour IndexedDB TTL, SQLite initialization
currently fetches 5 MB ranges. The browser controls Accept-Encoding and the
tested CDN also sends identity for full GETs. The sapi redirect target does
not expose Content-Range, which can cost an extra partial download.

Have Vite builds optionally publish the production Chinese release database
as a gzip byte stream under assets, alongside its source URL, strong ETag,
size and SHA-256 in the app. Use an opaque binary extension so HTTP decoding
does not consume the gzip layer. Existing asset deployment and BASE_URL apply.
Dev startup stays offline. A failed snapshot build leaves range loading enabled.

Only on a cache miss for that exact URL, check the live strong ETag with
a bounded no-store HEAD. On a match, GET the asset once, verify its digest,
decompress natively, check length and run SQLite validation before saving under the
original key. Unsupported browsers, hidden or changed validators and broken
assets use existing ranges. Abort stops both paths. Other locales, prerelease
and replay scripts stay independent. Savings last until the database changes
or the next matching build ships. Continuous coverage would require the
database publisher to produce a compressed representation on every update.

Test request counts, cancellation, corrupt data and version changes in Node.
Compare curl full and range responses, then use cold Chrome on a built site
to compare the cached SHA-256 with the source, measure transfer, search in
the editor, reload and simulate an unavailable asset.
