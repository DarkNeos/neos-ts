# Serve the current MyCard lobby after a release

An open lobby loads its waiting-room and duel modules on demand. Both MC spectating and solo play navigate to the waiting room after the game server accepts the connection. Vite's entry module names the exact JavaScript and CSS files that belong to its build.

On an iPhone 13 running iOS 27.2.1, the MyCard lobby still used `index-515c747b.js`. Its WebSocket opened, then Safari reported HTTP 404 for `index-1510fa05.js` and `Chat-cd48d64b.js`. The route error boundary logged `TypeError: Importing a module script failed.` and replaced the page with `/`. Solo play with the Rainbow bot on Koishi reached the same import error and redirect. A second request to `/match` with a fresh query string returned `index-242dd97d.js`; the ordinary URL still returned the earlier entry with `Cache-Control: max-age=7200`.

## Revalidate the HTML players actually open

At 12:10 Bangkok time on December 11, 2026, the affected iPhone requested the ordinary and query-suffixed lobby URLs seconds apart with the browser HTTP cache bypassed. The ordinary response referenced `index-515c747b.js` and reported a last modification at 10:23:57 and an expiration at 12:47:44. The query-suffixed response referenced `index-242dd97d.js` and reported a last modification at 11:56:46. This identifies a version mismatch on that day. Tracing earlier reports requires the entry hashes and module failures from those releases.

The MC operator manages the player-facing gateway. Configure it and any upstream CDN to revalidate HTML for `/`, `/match`, and other paths served by the SPA fallback. Check both the cache policy that the gateway uses internally and the header that reaches the browser. The same current HTML was served with a 2-hour lifetime on the player domain and a 10-minute lifetime on the asset CDN. When changing the policy, invalidate previously cached entry responses on all serving nodes. After a release, request the ordinary URL through the affected network and verify that it references the deployed build. A unique query string probes a different cache key and cannot establish that the ordinary URL has recovered.

## Serve the build from the player origin

Both production jobs use `npm run build:prod`, an alias of `npm run build`. Serve the objects under `neos/assets/` at `/assets/` and those under `neos/neos-assets/` at `/neos-assets/`. Keep these paths ahead of the HTML fallback. Verify the entry script, stylesheet, a lazy chunk and SQLite WASM on the player origin after deployment. See [cold starts](first-load.md) for the failure modes and the separate card data requests.

## Publish the files in dependency order

The GitLab deploy job publishes to the existing MyCard object store. It serializes deployments and records the GitLab pipeline ID on the entry object. A late job skips publication if a newer pipeline has already published. The job accepts entries from before this metadata was introduced. A new pipeline for an intentional revert can publish normally.

The job uploads the contents of `dist/assets/` first. Those build-specific filenames can coexist. Every entry document that is still cached, and every JavaScript module already running in an open tab, can continue to request its own lazy dependencies. Keep these objects when applying storage lifecycle rules.

The job next synchronizes the other public files, including the fixed-path field artwork, with their existing removal behavior. That sync excludes both the versioned assets and the entry document. The final upload replaces `index.html` with `Cache-Control: no-cache` so caches can store the document and must revalidate it before reuse. Configure the site's SPA fallback and CDN to honor this header for HTML responses including `/match`. Keeping the assets also protects clients that still receive cached HTML from upstream.

The first deployment starts protecting the assets that still exist. Refreshing cached HTML serves the current build on subsequent navigations. To recover a running lobby whose dependencies were already deleted, restore its matching `dist/assets/` from a verified build artifact, or reopen the lobby once the ordinary URL serves the current entry.

## Verify a release transition

Publish build A to an isolated bucket and open its lobby in Safari. Keep the tab open without visiting the waiting room. Publish build B with different waiting-room and duel module filenames. From the A lobby, join an ongoing MC match and watch a later action. Repeat from an A lobby for solo play and complete a turn action. Inspect the old lazy imports and their dependencies for successful responses. A fresh page must load B, and its HTML must request revalidation. An unrelated public file removed in B should disappear from the bucket. Rerun A's older pipeline after B, and check that the bucket still serves B and its fixed-path files.

## A separate crash after the duel board loads

The same iPhone later received the current entry on the ordinary lobby URL. Spectating and solo play both reached the duel route and then returned home. During solo play, Safari logged repeated GPU process exits with `memory-highwater` and terminated the page with `GPUProcessCrashedTooManyTimes`.

Both modes render the same play mat. Its turn background applied a 502-pixel or 602-pixel blur to a viewport-height gradient. On the affected phone, replacing that background treatment alone allowed a solo player to end a turn and a spectator to see subsequent board changes. The play mat now paints a gradient that fades directly to transparent and keeps the turn-dependent tint and movement. To reproduce the regression, test both modes on a physical device and check that play continues after the board appears.
