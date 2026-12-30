# Long first turns in editor training

The training room has **no turn countdown**. The prerelease service can
still close the connection while the player thinks. In a first-turn Main
Phase 1 reproduction, Chrome reported a clean close (1000) 300.117 seconds
after the last client message. Two server chat packets arrived during the
wait. There was no script error, time update, WIN or DUEL_END before the
disconnect notice. The player could no longer submit a command.

## Two independent timers

- [Training](../src/ui/Training/util.ts) passes the draft and opening
  options to the room handshake. The [join handler](../src/service/room/joinGame.ts)
  receives a time limit of zero. [SRVPro2 AI rooms](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/feats/windbot/join-windbot-ai.ts#L66-L77)
  default to unlimited time and disable reconnect. With zero time limit the
  [response timer](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/room/room.ts#L1498-L1513)
  never starts. A 999-second setting would introduce a finite limit and the
  default password already uses all 20 UTF-16 code units.
- The [client handler](https://github.com/purerosefallen/srvpro2/blob/9ff7ba15ed6b96ccb9832abb3e82d9193302a3b4/src/client/client-handler.ts)
  starts a separate five-minute idle timer after the handshake. Incoming
  client protocol messages other than handshake messages restart it. An
  external seated player in training has no exemption. Server broadcasts,
  opening menus and diagnostics requests do not reset this timer.

The timing matches that guard. A close code alone cannot identify the
initiator. For any individual incident, compare the last client message
with the deployed server's idle-disconnect log and gateway close log.
Elapsed time since the first turn and unrelated script errors cannot
establish the cause.

Keep the client clock, room password and protocol unchanged. A time
confirmation acknowledges a server clock update. Sending unsolicited
confirmations or gameplay responses would misrepresent activity. The
[session owner](../src/ui/Match/util.ts) excludes training from recovery.
Restarting creates a new duel. Supporting longer uninterrupted pauses needs
a server policy change or an agreed keepalive supported by the service.

## Reproducing in Chrome

From the repository root with access to card resources and the prerelease
server, run the live comparisons in separate browser contexts.

```sh
LIVE_TRAINING_LONG=1 npm run test:e2e:live -- tests/e2e/live/training-connection.spec.ts --project=chrome --workers=3
```

The fixture uses four Mystical Elves followed by 22 copies of Upstart Goblin
under the training room's deck-check exemption. Each activation draws the
next copy. Check the default first turn, five cards and no shuffle, then
start the 15-minute window at the playable prompt after NEW_TURN.

| Case     | Main Phase 1                           | Expected evidence                                                                                                                |
| -------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Active   | Activate a spell every 45 seconds.     | Each draw resolves, then a normal summon succeeds after 15 minutes.                                                              |
| Thinking | Pause for 225 seconds between actions. | Three spells resolve, then the same summon succeeds.                                                                             |
| Idle     | Leave the first prompt untouched.      | Characterize the current five-minute guard. Check the last send, close, blocked input and absence of a result through minute 15. |

For each successful summon, require the monster on the field and a new
server command prompt. Restart from the duel and check the new connection,
rules and opening hand. The idle case explicitly tests the current loss
of play. If the service changes its policy, require the same summon and
restart after the uninterrupted wait. Without the environment flag, the
suite runs only two short checks of play and restart.

The Playwright output includes a UTC trace per case. Times are local
observations. Read packet numbers against [protoDecl](../src/api/ocgcore/ocgAdapter/protoDecl.ts).
Look for game/40 (turn), game/90 (draw), game/50 (move), game/11 (next
command), 24 (time update), game/5 (WIN) and 22 (DUEL_END). Compare the
last send and receive with browser errors and close events. Separate
deliberate restart from earlier loss. The probe omits raw payloads, names,
chat content and close reasons. It observes application messages only,
and has no effect on release traffic or replay dispatch.
