# 1103 rooms and deck editing

## Problem and scope

Neos already exposes several custom-room WebSocket servers, but 1103 was only
reachable through the free-form custom-server field. That field also dropped
the path users had to remember. This change adds a first-class 1103 entry for
the verified live-room flow, and a separate deck editor format.

The 1103 server was checked on 2026-12-25 (Asia/Shanghai):

- `wss://ws.ocg1103nexus.com/neos` accepts the Neos client version 4962.
- Its WebSocket endpoint has an exact-origin allowlist. Requests without an
  `Origin`, or from the assignment port `http://127.0.0.1:15172`, receive
  HTTP 403. `https://neos.moecube.com`, `https://ocg1103nexus.com`, and the
  local dev/preview origins `http://127.0.0.1:4173`, `http://localhost:4173`,
  `http://127.0.0.1:5173`, and `http://localhost:5173` were accepted. No
  credentials are sent in the handshake.
- `STOC_JOIN_GAME` reports lflist `0x73ec4051` (1944862801), `mode: 0`,
  `duel_rule: 2`, `no_check_deck: 0`, `no_shuffle_deck: 0`, 8000 starting LP,
  a five-card starting hand, one card drawn per turn, and a 180-second room
  timer. The sequence `STOC_SELECT_HAND` → `STOC_HAND_RESULT` →
  `STOC_SELECT_TP` → `STOC_DUEL_START` → real `MSG_START` frames works for two
  players in one named room.
- The operators' public environment manifest identifies the format as
  1103-706, the 2011-03-01 banlist, an effective card pool through 2011-08-31,
  and 5392 cards:
  `https://ocg1103nexus.com/environment/current.json` →
  `https://ocg1103nexus.com/environment/1103-201103-v8/manifest.json`.
  The operators' public documentation also describes the 2011 OCG list and
  Master Rule 2.

## UI and connection behavior

Both `neos.config.json` and `neos.config.prod.json` add a `1103` preset. Unlike
the older host/port presets it has an empty port and `path: "/neos"`. The small
`formatServerAddress` helper appends a port only when one exists and then the
path, so the selected address is exactly
`wss://ws.ocg1103nexus.com/neos`; the path is not discarded by
`URL`/`normalizeWebSocketAddress`.

The 1103 choice is available in the lobby's Classic servers picker and custom-room server selector. It uses the
existing room-password field (the server treats the submitted password as its room name) and the normal live
room flow: join, wait room, upload deck, ready, host start, rock-paper-scissors,
turn choice and duel. The room name creates or joins a named room; leaving it
blank lets the server assign a room. See [Classic rooms](classic-server-entry.md) for verified
advanced controls shared by the two entry points.

The 1103 selection also disables two other-room features whose compatibility
with this server was not established:

- `allowRoomAI` is false, so the wait room does not render the Add AI dialog.
- `allowSpectatorSwitch` is false, so the wait room does not render its
  Join Spectator button.

There is no dedicated 1103 matchmaking or spectator-list entry. Existing MC
lobby entries continue to point at their own servers and are unrelated to the
1103 preset.

## Deck editor

The editor lists 1103 after 408. Use the operator's matching
[1103-201103-v8 release](https://ocg1103nexus.com/environment/1103-201103-v8/manifest.json)
for both the card database and the single 2011.3.1 list. The upstream asset
responses omit cross-origin permission for Neos. Ship the pinned files as
Vite assets and fetch only the player's card locale on first use. Portuguese
uses English card data, consistent with the release database. Check each file
against the manifest when updating the release.

Keep this SQLite connection separate from CardSources. Use the normal search
and filter implementation over this database alone. Look up card details,
including historical effect text, in the same pool. Hide modern stats and
effects immediately while loading the pool. For unavailable cards, keep the
name, artwork and removal controls alongside the reason. Keep existing deck IDs,
order and edits across format switches. Mark cards outside the pool with the
forbidden badge and prevent adding more copies. As in other formats, list
limits are badges, with final legality checked by the room server. Side decking
uses the room hash. Training, live card data and replay resources stay unchanged.

Persist the environment and each list choice independently. A failed download
must allow a retry without affecting startup or another format. Late loads
must not overwrite a more recent selection. Test this with delayed and failed
responses, saved preferences, a modern card, a historical effect and each
limit badge. Check the release hashes, card counts and real room list hash.

## State and compatibility

- Selecting 1103 recomputes the displayed endpoint from the current server id.
  It never reuses a previous custom address and keeps the existing generic
  room-password field copy.
- A server change keeps the existing reset logic for room password, advanced
  options and generated codes. The tests cover 1103 → 408 → 1103.
- No wire schema changed. The existing ordered socket stream, room bookkeeping,
  chat and replay code remain untouched. The default behavior of all existing
  server presets is unchanged (`allowRoomAI`/`allowSpectatorSwitch` default
  true when not explicitly disabled).
- The server option, pool download error and message for cards outside the
  pool are localized in Chinese, English, Japanese and Brazilian Portuguese.

## Verification

- `npm run typecheck` and `npm run lint`.
- `npm run test:unit` includes `tests/unit/deck-1103.test.ts` for file hashes,
  pool membership, alternate artwork and list compatibility.
- Run `npm run test:e2e -- --project=chrome tests/e2e/deck-1103.spec.ts`
  to check historical search, effect text, limits, switching and recovery.
  The cloud deck save test in `cloud-deck-library.spec.ts` also verifies that
  changing formats leaves a saved cloud deck untouched.
- `PLAYWRIGHT_BASE_URL=http://127.0.0.1:15172 npm run test:e2e --
--project=chrome tests/e2e/environment-1103.spec.ts`: URL/path, localized
  limits, state reset, mock join, and suppression of unverified controls.
- Existing `custom-server.spec.ts` and `room-advanced-options.spec.ts`
  regressions.
- `PLAYWRIGHT_LIVE=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npm run
test:e2e:live -- tests/e2e/live/environment-1103.spec.ts`: two real players
  on the real 1103 server, named-room entry, both ready, hand selection, turn
  choice, chat, a normal summon and end turn by player A, then a normal summon
  by player B on turn 2. Run this test against a Vite dev server (the test
  imports `/src/stores` to inspect room state, so a built `vite preview` dist
  cannot serve it). This call uses the allowed 5173 origin directly. When run
  on the assignment port it uses a test-only relay that preserves both the URL
  path and the production Origin; production builds do not use that relay.

The live proof also observes the server's `0x73ec4051` banlist hash and its
room settings in `roomStore`. The Lexmount Browser and iOS Safari trial results
live in the task report, outside this repository.
