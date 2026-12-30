# Checking a long first turn in editor training

A loss of transport in Main Phase 1 prevents the next command. A long turn
alone does not tell us whether a response timer expired, an idle socket
closed, or the duel ended. Compare two fresh editor sessions on the configured
prerelease server, starting each clock at the first server NEW_TURN and
waiting at least 14 minutes in Main Phase 1.

The training dialog passes the draft and opening options to startTraining.
The join handler stores the server's time_limit. Zero means unlimited here.
The default room password already uses all 20 UTF-16 code units. Leave the
password, clock and server rules unchanged. The session owner excludes
training from duel resume. Restarting opens a new connection with the saved
draft and options.

## Experiment

Use a fresh Chrome profile per run. Check first player, five cards and no
shuffle in the dialog, then check the server's join response and opening
hand. In the active run, repeatedly resolve a spell that draws one card.
In the idle run, leave the same prompt untouched. After the observation
window, summon a monster and require a new server command prompt and the
monster on the field. Restart from the duel and check the new handshake.

Observe both directions of the duel socket, browser errors and close events,
time updates and terminal messages separately. Log only packet kinds and
timing, selected rules and bounded error metadata. Exclude chat, raw frames,
credentials and close reasons. Keep the probe in Playwright so it cannot
alter release traffic or replay dispatch. A close code describes a browser
observation. Attributing the close to a particular hop requires independent
evidence from that hop.

## Running the check

From the repository root with Chrome and network access to the card resources
and prerelease server, run the two cases in parallel.

```sh
LIVE_TRAINING_LONG=1 npm run test:e2e:live -- tests/e2e/live/training-connection.spec.ts --project=chrome --workers=2
```

Without the environment flag this runs two short rounds per case to check
the fixture and restart. Only the long run covers the observation window.
It uses four Mystical Elves followed by 22 copies of Upstart Goblin under
the training room's deck-check exemption. Each activation draws the next
copy. The active case plays one every 45 seconds for 20 rounds. The idle
case sends no duel responses for the same 15 minutes. The wait starts at
the playable prompt, after NEW_TURN has arrived.

Each case writes a UTC text trace and a screenshot in its Playwright output
directory. The times are local observations, not server timestamps. Read
the packet numbers against [protoDecl](../src/api/ocgcore/ocgAdapter/protoDecl.ts).
In particular, look for game/40 (new turn), game/90 (draw), game/50 (move)
and game/11 (next idle command). Compare the last send and receive with
the browser's close code and clean flag, any script errors, time updates
(24), WIN (game/5) and DUEL_END (22). A close after the restart marker
belongs to deliberate teardown of the old connection. A quiet application
trace cannot rule out WebSocket control frames or traffic on other channels.
