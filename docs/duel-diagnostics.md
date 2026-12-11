# Finding the last known state of a Neos duel

When a player reports “my duel crashed”, support needs a code the player can share, the build they ran, the last phase their client applied, and any errors the client managed to report. Today the player can often see some of this evidence on their own device. There is no production client event index in this repository. This research proposes a small, structured event stream for Neos and a lookup that also works for errors in the lobby.

## Evidence available today

| Incident | What Neos observes and where to look | What a maintainer can establish |
| --- | --- | --- |
| A route fails to load or render | The root router boundary reads `useRouteError()`, logs the error object with “页面加载失败” in DevTools and shows an alert. At the root it offers reload. Elsewhere it calls `location.replace("/")`, which can clear the console unless logs were preserved. [Router](../src/ui/NeosRouter.tsx) · [RouteError](../src/ui/RouteError.tsx) | A player can share the error from their browser. The boundary covers failures handled by React Router. An event-handler exception or an unhandled promise rejection can surface separately in DevTools. The production entry point has no global error uploader. [App entry](../src/main.tsx) |
| A live connection fails | Opening the socket logs a console line and starts the handshake. The stream reports open, an opening timeout (15 s), errors or an unexpected close. The close handler discards the browser's close details. A deliberate close suppresses the subsequent close notification. The caller records the **current** state and message and waits separately for room acknowledgement (20 s). [Handshake](../src/service/onSocketOpen.ts) · [Stream](../src/infra/stream.ts) · [Session owner](../src/ui/Match/util.ts) | The player sees the connection notice, possibly a save-replay action. The store is in memory. A timeout, failed send, receive/dispatch failure and server-initiated close can have different local paths. The notice alone cannot identify a network or server root cause. [Send path](../src/middleware/socket.ts) · [Store](../src/stores/connectionStore.ts) · [Notice](../src/ui/Shared/ConnectionStatus/index.tsx) |
| The duel stops progressing | The live receive hook splits frames and calls `record` **before** queueing presentation. The replay store tracks seat/name metadata and retains game messages and server replay payloads. The action history shown on the field also contains card codes and hints. [Receive hook](../src/middleware/socket.ts) · [Recorder and archive](../src/stores/replayStore.ts) · [History](../src/stores/historyStore.ts) | While the document survives, a player can download an available YRP3D and choose to share it separately. Its last packet can be ahead of the phase the handler applied. The archive lives in memory until downloaded. Neither it nor the action history provides a searchable client error trail. [Download](../src/ui/Shared/SaveReplayButton.tsx) · [Ordered dispatch](../src/service/onSocketMessage.ts) |
| The browser or renderer exits unexpectedly | The process can disappear before JavaScript runs a close/error callback or finishes a request. Unexported in-memory evidence can disappear with it. [Browser lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) | A previously saved replay may survive. With the proposed collector, earlier committed events also survive. Silence after a checkpoint is compatible with a kill, a normal tab close, suspension, offline play or failed delivery. It does not establish an OOM, an exit time or a native stack. |

For a controlled reproduction, the optional Vite animation debug server can receive browser errors and DOM/card snapshots and write JSONL under `/tmp` on its host. It requires its special server and a browser opt-in. It captures details such as hand card attributes and the client address, so its payload is unsuitable for the production collector. [Debug client](../scripts/animation-debug-client.js) · [Debug server](../scripts/animation-debug-server.mjs)

## Proposed collection

Generate a random `case_id` for each live connection attempt, before initialization. Show a “Copy diagnostic code” action in the waiting room, duel and connection notice. Keep the most recent code and its time locally for seven days so a returning player can retrieve it from the lobby, including after a reload if browser storage survived. Within one connection, increment `game_no` at each applied game start, including after side decking. A code identifies one client's attempt. A reconnect gets a new code, and the opponent's client has its own. Use a fresh page-scoped code for errors outside a live session. Never attach an old duel code merely because it remains available to copy.

| Fields on a stored event | Source and meaning |
| --- | --- |
| `case_id`, `seq`, `release` | New. Allocate a monotonic sequence within each code and preserve it across retries. The tuple `(case_id, seq)` is unique. Stamp the running bundle with its immutable build ID during both GitLab and Wrangler builds and keep its commit mapping. The package version, handshake version and prerelease card resource version cannot identify a deployed bundle. [Build](../package.json) · [Resource version](../src/infra/resourceVersion.ts) |
| `event`, `route`, `received_at` | New allowlisted event type, coarse page enum (such as `lobby` or `duel`) and collector UTC timestamp. Order observations by `seq`, since retries can arrive late. Use receipt time for search windows and expiry. |
| `game_no`, `turn`, `phase` | Live fields only. Carry the most recently applied game number, turn count and normalized phase on each event, including errors. Use null while unknown. Existing start, turn and phase handlers supply the observations. Battle and damage-step handlers also change the phase. [Start](../src/service/duel/start.ts) · [Turn](../src/service/duel/newTurn.ts) · [Phase](../src/service/duel/newPhase.ts) · [Battle](../src/service/duel/battle.ts) · [Damage step](../src/service/duel/duelEvent.ts) |
| `error_kind`, optional `frame` | New. Use a bounded class such as `ws_timeout`, `ws_closed`, `dispatch_error` or `TypeError`. For scripts, keep at most an application bundle identifier from the release manifest plus numeric line/column, when available. A maintainer can resolve it with private build-matched source maps if generated and retained. Unknown classes map to `other`. |

- **Page errors.** Capture the router error before redirect. Register early listeners for uncaught script errors and unhandled rejections, and report caught initialization/dispatch failures at the catch site. Deduplicate overlapping observations. Errors before the reporter loads can still be missed.
- **Live milestones.** Emit attempt, confirmed room join, game start, changed phase, terminal socket/error state, deliberate leave and observed game end. Sample the live store after an applied change, independently of animation completion. Bind the reporter to the current connection and check the attempt token. Retire it when replaced and exclude local replay import, seek and playback. WebSocket open precedes the confirmed join. [Join handler](../src/service/room/joinGame.ts) · [Game result](../src/service/duel/win.ts) · [Room end](../src/service/room/duelEnd.ts)
- **Delivery.** Send milestones and errors promptly in the background. Do not await telemetry inside a game handler or delay a redirect. While visible and in a live duel, one checkpoint per minute of otherwise quiet play bounds staleness when delivery works. Try a small keepalive flush on becoming hidden. A successful enqueue (including a beacon returning true) cannot certify storage. Only a committed row counts. Return success after commit, retry transient failures with the same keys and bounded backoff, and stop on expiry or permanent rejection. [Beacon delivery semantics](https://www.w3.org/TR/beacon/)
- **Privacy and limits.** Construct rows from this allowlist at the source and validate types, enums, lengths and release manifest values again at ingestion. Omit cookies, auth headers, referrers and URL query strings from telemetry requests. Keep account names, room passwords, server addresses, chat, card codes, hand/deck contents, raw packets, replay attachments, arbitrary error messages and console/DOM breadcrumbs out of rows. Disable request-body and identifying access logs on the collector. Restrict queries to maintainers. A code is a lookup key, never permission to read.
- **Budget and expiry.** Start with a 16 KiB request cap, 20 buffered events, at most 12 routine phase/checkpoint events per minute per case, and a separate allowance of 5 distinct errors per minute. Coalesce excess phases to the latest and expire unsent events within five minutes. Enforce server-side and aggregate limits because clients can invent IDs. Count drops by reason without case IDs. Expire searchable rows after seven days, filter reads at that cutoff and prune by receipt time daily. On restore, expire old rows before reopening queries. D1 recovery history can retain deleted data another 7 days on Free or 30 on Paid. [Recovery windows](https://developers.cloudflare.com/d1/reference/time-travel/)

## Worked support lookup

The following are synthetic committed rows for one case, `871dd99c-0be4-4386-952d-55284e13e216`, on example release `pilot-4a12f90`. All times are UTC on the same day. The last column identifies an existing local signal. The code, build stamp, sequence, timestamps and central rows all require new instrumentation.

| seq | received_at | event | route | game_no | turn | phase | error_kind | Existing signal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 14:02:01 | attempt | lobby | — | — | — | — | Live connect begins |
| 2 | 14:02:03 | room_joined | lobby | — | — | — | — | Server acknowledgement sets `joined` |
| 3 | 14:02:19 | game_started | waiting_room | 1 | — | — | — | `MSG_START` changes the room stage before navigation to the field |
| 4 | 14:02:22 | phase_changed | duel | 1 | 1 | DRAW | — | Turn and phase applied |
| 5 | 14:02:29 | phase_changed | duel | 1 | 1 | MAIN1 | — | Phase applied |
| 6 | 14:02:41 | connection_closed | duel | 1 | 1 | MAIN1 | ws_closed | Unexpected close callback |

Ask for the copied code and approximate incident time. In the maintainer console, bind `:case_id` and `:cutoff_utc` (the seven-day retention boundary, in the same UTC timestamp format as storage). Return the surrounding rows, newest observation first.

```sql
SELECT seq, received_at, release, event, game_no, turn, phase, error_kind, frame
FROM client_events
WHERE case_id = :case_id AND received_at >= :cutoff_utc
ORDER BY seq DESC;
```

Row 6 identifies a close observed on the reporting client, on build `pilot-4a12f90`, game 1, turn 1, Main Phase 1. The preceding row shows when that phase was first reported. If the process died after row 5 and row 6 never reached storage, the same query would start at 5. Support could report the build and last known phase, with no recorded close or error. If zero rows match, check the code, time window and collection health before drawing conclusions.

For “the lobby broke after the update”, bind the release and use the same cutoff. The result groups reported lobby errors by class, including errors from visitors who never joined a duel. A matching frame from an individual row can narrow down the failing call site.

```sql
SELECT release, error_kind, COUNT(*) AS reports
FROM client_events
WHERE route = 'lobby' AND error_kind IS NOT NULL
  AND release = :release AND received_at >= :cutoff_utc
GROUP BY release, error_kind
ORDER BY reports DESC;
```

## Deployment choice

The primary GitLab deployment syncs static files to MinIO and serves a CDN build. The alternate Wrangler deployment serves static assets on its own domain. Neither template contains an event ingestion or query service. Keep the collector at a separate HTTPS endpoint, configure allowed origins and the site's `connect-src` policy where applicable, and omit credentials on cross-origin posts. The duel server and its protocol need no changes. [GitLab pipeline](../.gitlab-ci.yml) · [Cloudflare deployment](cloudflare-deployment.md)

| Option | Integration and operations | Cost drivers |
| --- | --- | --- |
| **Managed Worker + D1 (preferred pilot)** | Add a write-only Worker and a D1 binding. Use a uniqueness constraint on `(case_id, seq)`, an index for release/route/error searches and an expiry index. Use a restricted maintainer query surface or the Cloudflare console. Add scheduled expiry, quota monitoring and private source-map lookup. One collector serves either static deployment. | Workers Free includes 100,000 requests/day. D1 Free includes 100,000 row writes/day and limits each database to 500 MB. Index writes and deletions consume quota. Workers Paid starts at USD 5/month plus applicable overages. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Database limits](https://developers.cloudflare.com/d1/platform/limits/) |
| **Sentry SaaS** | The browser SDK and private source-map upload can provide error grouping with less custom tooling. Send milestones as independently ingested structured logs so the last checkpoint remains searchable even when the client sends no exception. Filter logs and exceptions before sending, disable automatic DOM/console breadcrumbs and session replay, and test the actual envelope. | Error quotas and seats depend on the plan. Plans include 5 GB/month of logs. The published log lookback is 30 days. Verify that a seven-day retention requirement can be met before choosing this option. [Structured logs](https://sentry.io/product/logs/) · [Log retention](https://blog.sentry.io/log-drains-now-available/) |
| **Self-hosted HTTPS collector + SQLite** | Deploy the same validator and queries behind an existing reverse proxy on a persistent host. Give one service ownership of the DB file. The team owns TLS, access control, disk and write contention alerts, patching, expiry jobs, backup rotation and restore drills. A static bucket alone cannot run it. | Budget for a VM or existing spare capacity, persistent disk, backups and operator time. Size from observed rows, index and journal growth, peak writes and the backup window. Reusing a host reduces incremental rent but shares its failure domain. |

For illustration, 1,000 duels/day at 16 retained rows each plus 500 other page errors is 16,500 logical inserts/day and 115,500 live rows over seven days. At an assumed 0.5 KB/row that is roughly 58 MB of payload before indexes, SQLite overhead and backups. Use a pilot to measure actual metered reads/writes (including expiry), disk size, drops and time between checkpoints. The managed option gives maintainers both example queries with little infrastructure to operate and a small initial spend. Choose self-hosting if data must stay on team-operated infrastructure or observed load and staffing justify running the service.
