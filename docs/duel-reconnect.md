# Recover a disconnected live duel

A seated player can lose the live transport with the page still visible.
On Koishi, the opponent could summon while the first player was offline.
Restoring connectivity left the first player on the old field with only
one socket ever opened. The [Home Screen recovery](resume-mobile-duel.md)
path required a previous standalone suspension.

## Entry and ownership

Keep the duel and its identity in the current Match session. Reuse the
existing recovery handshake when a live player loses the transport on
`/duel`. Offer **Resume duel** on the disconnect banner when online.
This allows a player to wait for a stable network even if the browser never
reported going offline. Focus and network changes alone cannot use this
manual offer. Keep automatic recovery for standalone suspension and the
existing 15-second window after a visible, online return. A working socket, lobby, spectator, local replay,
training session, completed game or decoding failure must not start recovery.

ConnectionStatus blocks input while offline or resuming. Match owns the attempt
token, timeout and cancellation. The connection store carries the recovery
mode only for the failed transport. Starting the attempt consumes the offer.
A second close, a late callback or a failed handshake cannot issue a second join.
Continue draining queued results and ordinary closed streams until replacement. Cancel old prompts without sending them.
DuelResume verifies mode, seat and players before uploading the opening deck.
Only the original perspective and a coherent field snapshot unlock play.
An expired room or failed handshake must leave a clear way back to the lobby.
Do not re-match, auto-ready, persist secrets or replay responses.

## Verification

Use two isolated Chrome players in a Koishi custom room with select-place.ydk.
Record the initial seat, phase, field, hand and LP. Close one transport while
offline in the foreground and while hidden in standalone mode. Let the opponent
summon, verify the updated field, then interrupt an active choice. Check the
replacement connection receives exactly one explicit response and the opponent
reaches the next turn. Test cancellation, terminal results, failed recovery
and late events with deterministic browser fixtures. After the opponent surrenders
during an outage, check the failure banner and return to the lobby. Run the
unit suite, type checks, lint and build.

- `npm run test:e2e:live -- tests/e2e/live/resume-duel.spec.ts`
- `npm run test:e2e -- --project=chrome tests/e2e/session-and-selection.spec.ts`
- `node --test tests/unit/duel-resume.test.ts`
