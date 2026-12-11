# Finding the last known state of a Neos duel

[简体中文](duel-diagnostics-zh_CN.md)

When a player reports “my duel crashed”, support needs a code the player can share, the build they ran, the last phase their client applied, and any errors the client managed to report. This research records the evidence available before instrumentation and the rationale for a team-operated HTTPS collector backed by private PostgreSQL. The [deployment guide](diagnostics-deployment.md) describes the implemented feedback flow and operating procedure. Maintainers would use two internal queries to investigate individual duels and errors in the lobby.

## Evidence available today

| Incident | What Neos observes and where to look | What a maintainer can establish |
| --- | --- | --- |
| A route fails to load or render | The root router boundary reads `useRouteError()`, logs the error object with “页面加载失败” in DevTools and shows an alert. At the root it offers reload. Elsewhere it calls `location.replace("/")`, which can clear the console unless logs were preserved. [Router](../src/ui/NeosRouter.tsx) · [RouteError](../src/ui/RouteError.tsx) | A player can share the error from their browser. The boundary covers failures handled by React Router. An event-handler exception or an unhandled promise rejection can surface separately in DevTools. The production entry point has no global error uploader. [App entry](../src/main.tsx) |
| A live connection fails | Opening the socket logs a console line and starts the handshake. The stream reports open, an opening timeout (15 s), errors or an unexpected close. The close handler discards the browser's close details. A deliberate close suppresses the subsequent close notification. The caller records the **current** state and message and waits separately for room acknowledgement (20 s). [Handshake](../src/service/onSocketOpen.ts) · [Stream](../src/infra/stream.ts) · [Session owner](../src/ui/Match/util.ts) | The player sees the connection notice, possibly a save-replay action. The store is in memory. A timeout, failed send, receive/dispatch failure and server-initiated close can have different local paths. The notice alone cannot identify a network or server root cause. [Send path](../src/middleware/socket.ts) · [Store](../src/stores/connectionStore.ts) · [Notice](../src/ui/Shared/ConnectionStatus/index.tsx) |
| The duel stops progressing | The live receive hook splits frames and calls `record` **before** queueing presentation. The replay store tracks seat/name metadata and retains game messages and server replay payloads. The action history shown on the field also contains card codes and hints. [Receive hook](../src/middleware/socket.ts) · [Recorder and archive](../src/stores/replayStore.ts) · [History](../src/stores/historyStore.ts) | While the document survives, a player can download an available YRP3D and choose to share it separately. Its last packet can be ahead of the phase the handler applied. The archive lives in memory until downloaded. Neither it nor the action history provides a searchable client error trail. [Download](../src/ui/Shared/SaveReplayButton.tsx) · [Ordered dispatch](../src/service/onSocketMessage.ts) |
| The browser or renderer exits unexpectedly | The process can disappear before JavaScript runs a close/error callback or finishes a request. Unexported in-memory evidence can disappear with it. [Browser lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) | A previously saved replay may survive. With the proposed collector, earlier committed events also survive. Silence after a checkpoint is compatible with a kill, a normal tab close, suspension, offline play or failed delivery. It does not establish an OOM, an exit time or a native stack. |

For a controlled reproduction, the optional Vite animation debug server can receive browser errors and DOM/card snapshots and write JSONL under `/tmp` on its host. It requires its special server and a browser opt-in. It captures details such as hand card attributes and the client address, so its payload is unsuitable for the production collector. [Debug client](../scripts/animation-debug-client.js) · [Debug server](../scripts/animation-debug-server.mjs)

## Proposed collection

### How players find their code

Before initializing a live connection, generate its `case_id` with `crypto.randomUUID()` and save it locally with the time. Show **Copy diagnostic code** and a selectable full code in the waiting room, duel menu and disconnect notice. Ask the player for the code and approximate incident time. The code identifies one client's connection attempt. Increment `game_no` for a new game after side decking. Reconnects and opponents have separate codes.

Show the code on the error fallback. Non-home route errors currently redirect to the home page, so persist the code before redirecting. Add **Help and feedback → Recent diagnostic codes** on the home and lobby pages, listing recent codes by time so players can find the affected attempt after a reload, reconnect or process exit. Retain only the code, time and route category locally for seven days. For lobby and deck editor errors, save the code for that page instance when an error occurs. Merely visiting the home page must preserve earlier incidents. If local storage is unavailable or has been cleared, the current code can still be shown but recovery on the next visit may be impossible.

| Fields on a stored event | Source and meaning |
| --- | --- |
| `case_id`, `seq`, `release` | New. Allocate a monotonic sequence within each code and preserve it across retries. The tuple `(case_id, seq)` is unique. Stamp each production bundle with an immutable build ID. Keep the commit mapping and any matching source maps in private release storage, outside the published static files. The package version, handshake version and prerelease card resource version cannot identify a deployed bundle. [Build](../package.json) · [Resource version](../src/infra/resourceVersion.ts) |
| `event`, `route`, `received_at` | New allowlisted event type, coarse page enum (such as `lobby` or `duel`) and collector UTC timestamp. Order observations by `seq`, since retries can arrive late. Use receipt time for search windows and expiry. |
| `game_no`, `turn`, `phase` | Live fields only. Carry the most recently applied game number, turn count and normalized phase on each event, including errors. Use null while unknown. Existing start, turn and phase handlers supply the observations. Battle and damage-step handlers also change the phase. [Start](../src/service/duel/start.ts) · [Turn](../src/service/duel/newTurn.ts) · [Phase](../src/service/duel/newPhase.ts) · [Battle](../src/service/duel/battle.ts) · [Damage step](../src/service/duel/duelEvent.ts) |
| `error_kind`, optional `frame` | New. Use a bounded class such as `ws_timeout`, `ws_closed`, `dispatch_error` or `TypeError`. For scripts, keep at most an application bundle identifier from the release manifest plus numeric line/column, when available. A maintainer can resolve it with private build-matched source maps if generated and retained. Unknown classes map to `other`. |

### Shared capture for page rendering

Mount one shared React error boundary at the root layout's child-route outlet. Its `componentDidCatch` passes failures from the lobby, deck editor and duel to the same reporter. The root data route already declares `RouteError`, so React Router can handle page failures before they reach a boundary outside `RouterProvider` in `main.tsx`. The application root can reuse the same boundary for providers outside the router. Route loading failures continue through `RouteError` to the reporter as `route_error`. [App entry](../src/main.tsx) · [Route tree](../src/ui/NeosRouter.tsx) · [Root layout](../src/ui/Layout/index.tsx) · [Router error boundary](https://reactrouter.com/6.30.1/route/error-element)

| Page that threw during render | Stored `route` | `case_id` shown to the player and used for lookup |
| --- | --- | --- |
| Lobby `/match/*` | `lobby` | Current lobby page instance |
| Deck editor `/build` | `build` | Current deck editor page instance |
| Live duel `/duel` | `duel` | Current connection attempt, continuing its event sequence with the last known game, turn and phase |
| Replay or another `/duel` view without a current live connection | `duel` | Independent page-instance code with null game, turn and phase |

Supply the page identity and code at the shared entry so they are available even on the first render. The layout can keep the previous outlet visible during a transition. Retain the boundary and its page identity and code with that displayed subtree so a lobby failure during navigation to the deck editor still belongs to the lobby. Start the next page with fresh boundary state and render the error fallback independently of the failed subtree. Reporting, copying and saving before a redirect all use the same code. Deduplicate overlapping captures of an exception. After commit, the case query below returns the `render_error` with its route, release, exception class and any available frame. [Outlet transitions](../src/ui/Layout/routeVeil.ts) · [React error boundaries](https://react.dev/reference/react/Component#componentdidcatch)

For acceptance, throw a `TypeError` on first render in each of the three pages. Copy the code from the fallback or retrieve it from recent codes after returning home. Each code must return exactly one render error for that failure on the expected route. The duel code should also return the preceding phase. Also enter the same `/duel` route through replay and trigger a render failure. The displayed code must return only the current page error, with no events from a prior live duel. Separately fail a loader and check for a single `route_error`. [Replay entry](../src/ui/Match/ReplayModal/index.tsx)

### Other errors and events

- **Type and asynchronous errors.** CI reports static TypeScript failures via `npm run typecheck`. A browser `TypeError` is a runtime exception. Use `event` for the capture site and `error_kind` for the exception class. Capture uncaught click-handler errors via `window.addEventListener("error", …)` (`script_error`), unhandled promise rejections at `unhandledrejection`, and caught initialization or dispatch errors at their catch sites. Failures before startup and visual defects that throw no exception can still go unreported. [CI type check](../.github/workflows/ci.yml)
- **Live milestones.** Emit attempt, confirmed room join, game start, changed phase, terminal socket/error state, deliberate leave and observed game end. Sample the live store after an applied change, independently of animation completion. Bind the reporter to the current connection and check the attempt token. Retire it when replaced and exclude local replay import, seek and playback. WebSocket open precedes the confirmed join. [Join handler](../src/service/room/joinGame.ts) · [Game result](../src/service/duel/win.ts) · [Room end](../src/service/room/duelEnd.ts)
- **Delivery.** Send milestones and errors promptly in the background. Do not await telemetry inside a game handler or delay a redirect. While visible and in a live duel, one checkpoint per minute of otherwise quiet play bounds staleness when delivery works. Try a small keepalive flush on becoming hidden. A successful enqueue (including a beacon returning true) cannot certify storage. Only a committed row counts. Return success after commit, retry transient failures with the same keys and bounded backoff, and stop on expiry or permanent rejection. [Beacon delivery semantics](https://www.w3.org/TR/beacon/)
- **Privacy and limits.** Construct rows from this allowlist at the source and validate types, enums, lengths and release manifest values again at ingestion. Omit cookies, auth headers, referrers and URL query strings from telemetry requests. Keep account names, room passwords, server addresses, chat, card codes, hand/deck contents, raw packets, replay attachments, arbitrary error messages and console/DOM breadcrumbs out of rows. Disable request-body and identifying access logs for the diagnostics endpoint on both the reverse proxy and the collector. Restrict queries to maintainers. A code is a lookup key, never permission to read.
- **Budget and expiry.** Start with a 16 KiB request cap, 20 buffered events, at most 12 routine phase/checkpoint events per minute per case, and a separate allowance of 5 distinct errors per minute. Coalesce excess phases to the latest and expire unsent events within five minutes. Enforce server-side and aggregate limits because clients can invent IDs. Count drops by reason without case IDs. Expire searchable rows after seven days, filter reads at that cutoff and prune by receipt time daily. If recovery copies are needed, prune before taking each backup, encrypt it in team-controlled storage and set expiry for both recovery copies and any WAL archives that can restore the data. The target is at most seven more days on recovery media after rows leave the seven-day query window. Confirm that a shared cluster's recovery policy meets this target before using it. Apply the current cutoff on restore before reopening queries.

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

Ask for the player's code and approximate incident time. The internal read-only command binds the case ID as `$1` and its own seven-day UTC cutoff as `$2`. The most recent observation comes first.

```sql
SELECT seq, received_at, release, route, event, game_no, turn, phase, error_kind, frame
FROM client_events
WHERE case_id = $1 AND received_at >= $2
ORDER BY seq DESC;
```

Row 6 identifies a close observed on the reporting client, on build `pilot-4a12f90`, game 1, turn 1, Main Phase 1. The preceding row shows when that phase was first reported. If the process died after row 5 and row 6 never reached storage, the same query would start at 5. Support could report the build and last known phase, with no recorded close or error. If zero rows match, check the code, time window and collection health before drawing conclusions.

For “the lobby broke after the update”, bind the release as `$1` and the same cutoff as `$2`. The result groups reported lobby errors by class, including errors from visitors who never joined a duel. A matching frame from an individual row can narrow down the failing call site.

```sql
SELECT release, error_kind, COUNT(*) AS reports
FROM client_events
WHERE route = 'lobby' AND error_kind IS NOT NULL
  AND release = $1 AND received_at >= $2
GROUP BY release, error_kind
ORDER BY reports DESC;
```

## Team-operated deployment

The GitLab pipeline publishes static files to MinIO. The browser sends events to `POST /v1/events` on a team-operated hostname. A team reverse proxy routes them to the collector, which connects to PostgreSQL through a private connection pool. The browser receives only the HTTPS endpoint. Allow the intended site origins and the endpoint in the site's `connect-src` policy, and omit credentials and referrers. [GitLab pipeline](../.gitlab-ci.yml)

### How a batch becomes database rows

Each request carries one case ID and release. For example, the last two milestones in the timeline produce this batch. The endpoint accepts event summaries and excludes raw packets, replay files and hand contents.

```json
{
  "case_id": "871dd99c-0be4-4386-952d-55284e13e216",
  "release": "pilot-4a12f90",
  "events": [
    {"seq": 5, "event": "phase_changed", "route": "duel", "game_no": 1, "turn": 1, "phase": "MAIN1"},
    {"seq": 6, "event": "connection_closed", "route": "duel", "game_no": 1, "turn": 1, "phase": "MAIN1", "error_kind": "ws_closed"}
  ]
}
```

Each event occupies one row in `client_events`. PostgreSQL supplies the receipt time. Page-only errors can leave the game, turn and phase fields null.

```sql
CREATE TABLE client_events (
    case_id uuid NOT NULL,
    seq integer NOT NULL CHECK (seq > 0),
    release text NOT NULL,
    event text NOT NULL,
    route text NOT NULL,
    game_no integer,
    turn integer,
    phase text,
    error_kind text,
    frame text,
    received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (case_id, seq)
);
CREATE INDEX client_events_expiry ON client_events (received_at);
CREATE INDEX client_events_errors ON client_events (release, route, error_kind, received_at)
    WHERE error_kind IS NOT NULL;
```

Validate the whole batch against the limits, release manifest, field types and enums before opening a short transaction. Bind each event to the following insert, using NULL for absent optional fields. Acknowledge only after the entire batch commits. Roll back on transient failure and retry with the original sequence numbers. If the response is lost after commit, the retry skips existing rows and preserves their original content and receipt times. [PostgreSQL INSERT](https://www.postgresql.org/docs/current/sql-insert.html)

```sql
INSERT INTO client_events
    (case_id, seq, release, event, route, game_no, turn, phase, error_kind, frame)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (case_id, seq) DO NOTHING;
```

### Database choice and ownership

Use internal PostgreSQL starting with the pilot. Multiple collectors can write concurrently while maintainers look up a case or a release. Keep the database on the private network. Give the intake role only the privileges required for insert and duplicate detection. Use separate roles for read-only support queries and scheduled cleanup. A case ID grants no database access. Maintainers use the two queries and private source maps to reply with the last confirmed phase and any recorded error.

Reuse an internal PostgreSQL instance if it meets capacity and retention requirements. A new instance also needs compute, storage, encrypted backups, restore drills and on-call ownership. For illustration, 1,000 duels/day at 16 events each plus 500 other page errors gives 16,500 rows/day. At an assumed 0.5 KB/row, seven days hold roughly 58 MB of event payload before indexes, WAL and backups. Monitor commit latency, disk use, rejected batches and expiry jobs during the pilot.
