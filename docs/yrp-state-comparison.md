# Comparing a local YRP with the rendered replay

The reference is the live WASM duel that produces the lobby replay. An optional
observer reads uncached query bytes after the opening refresh and at the end of
each process batch that emits records. The comparison tool installs this
observer in its private Vite worker. The normal lobby skips diagnostic sampling.
Each observation includes the response cursor before submission, raw core events,
and the inclusive YRP3D record index after field updates. Queries cannot recover
a board between two messages returned together.

The browser imports the file from the lobby and reconstructs the timeline once
through the existing replay dispatcher. It renders and reads the mat at each
observed boundary. The independent reference decoder reads little-endian core
query bytes directly. Card addresses use engine controller, named zone, sequence
and optional material index. Fixed zones retain empty slots. The observer keeps
the original seating throughout. A local JSON report includes both complete
snapshots even on a match. Reports can contain the identities of hidden cards.

## Starting the rendered inspection

The lobby opens the replay stream and dispatches the opening message before
navigation mounts the duel mat. Ordinary playback can reach a card movement
while the lazy duel route is still loading. That movement waits for its card
component to acknowledge it. A later diagnostic seek must wait for the active
handler to finish, so it cannot reconstruct even the first checkpoint if the
component missed the movement.

The diagnostic observer pauses playback when the opening handler signals
`playbackReady`. This lets navigation complete with the next record held at
the normal pause boundary. Once the replay controls mount, the runner seeks
through the requested records. Each snapshot still requires the mat's render
acknowledgement for that revision. This handshake is installed only by the
comparison command.

To exercise this ordering, hold the lazy duel route during import, wait for
the opening pause, release the route, and check that inspection returns the
requested rendered boards in order. Run the CLI with the original resource set
to check pairing and report any remaining state differences.

## Losing the inspection page during a seek

In `23012.yrp` the report stopped pairing boards after record 302. The
next record is a SelectChain for 101307067. The same input and resources
can pass all 370 checkpoints. Playwright reports a lost execution context
for several Chrome protocol errors. That message alone cannot establish
that a navigation occurred or that the card caused the failure.

The diagnostic runner awaits one page evaluation for the whole seek.
Reloading the duel document after writing record 302 destroys that wait.
The worker has already posted the complete reference, so treating this
as a terminal failure leaves 155 core snapshots without rendered boards.

On loss of that evaluation's context, retire the page, drain accepted
writes and allow one fresh lobby import. Keep the original reference and
the report prefix, including any differences. Check that the new import
reproduces the same engine checkpoints and card redirects before accepting
more boards. Seek from the beginning through the normal dispatcher, asking
for render acknowledgements only at records still missing from the report.
The write cursor advances over all batches for a record together.

A second loss, a changed reference, a failed import, a page or write error,
a stalled render or an interrupt must still produce an error report. This
recovery belongs only to the CLI. It changes neither player controls nor
gameplay, comparison rules or report format.

In Chrome, force a main-document reload from a real board callback. Compare
the recovered report with an uninterrupted run and repeat the loss to check
the failure prefix. With the original replay and resource bundle, check
records 302, 303 and 505, all 370 pairs and zero unpaired checkpoints.

## Progress after a rendered board is written

In 00734.yrp the last paired record was 136 (checkpoint 88, response 36).
The next batch contains a selection hint and ends at record 138. The hint
handler updates the store synchronously. Replaying the same file can yield
331 matches. The original timeout alone cannot identify which wait stalled.

The mat first confirms the current render revision. The inspection callback
then sends a snapshot to the runner and waits for Playwright to return the
binding result before dispatching more records. Withholding that result
after record 136 has been written reproduces the 45-second stall with 242
unpaired checkpoints, even though the page is responsive.

Keep backpressure and send each board once. If the binding result is slow,
ask the runner once for the last fully written record. Only a positive
confirmation for this exact record may stand in for the missing reply.
The runner serializes writes, including all batches sharing a record.
Check its cursor after those writes and reject progress on collection errors.
A slow write, an earlier record or a missing reply cannot acknowledge a
different board. Keep the existing watchdog for a genuinely stalled page.
This affects the diagnostic observer only. The render revision handshake,
lobby playback, live duels, comparison rules and JSON format stay unchanged.

Verify delayed and missing acknowledgements, write failures and late replies.
In Chrome, withhold a binding result mid-replay and check each checkpoint
against an uninterrupted run. Repeat with 00734.yrp through record 448 and
check the full JSON, including the chain and hint at records 136 and 138.

## Run a comparison

Use Node 24, the pinned submodule, the lockfile dependencies, and installed
Google Chrome. From the repository root run:

```sh
npm run fields:init
npm ci
npm run replay:compare -- game.yrp --resources ./replay-resources --output ./report.json
```

The resource directory contains `cards.cdb`, `test-release.cdb`, `script.zip`,
`strings.conf` and `lflist.conf`. For a new comparison run, prepare the current
databases and generate the [competitive bundle](mycard-replay-scripts.md)
with `npm run replay:scripts -- ./replay-resources/script.zip`. Use a fresh
directory for each batch. A recording may reject the current rules. Check
`firstDifference` before excluding a rules mismatch from a board audit.
For replays involving prerelease cards, also provide the lobby's
`idChangelog.jsonp` (JSON object), `test-release-v2.json`, `version.txt` and
any required Lua files in `pre-release/`. The runner serves these files to
Chrome locally. Other external requests, including card artwork, are blocked.
A new browser profile, local server and private checkpoint spool belong to
each run. Use `--port 15173` to select a specific available loopback port.

| Exit | Report result | Meaning |
| --- | --- | --- |
| 0 | `equal` | All observable comparisons at all completed boundaries agree. |
| 1 | `different` | Replay finished and at least one field differs. |
| 2 | `execution-error` | Missing input/resources, invalid replay, failed reconstruction, browser failure or no usable checkpoints. An error takes precedence over differences. |

The tool atomically replaces the specified JSON output on completion. Use a
writable output directory with space for the complete JSON and temporary core
spool. Private local reports can contain both decks, hands and original names.

## Read the JSON

`input`, `versions` and `resources` identify the actual input, checkout, WASM,
scripts and databases. `termination` distinguishes an explicit win, engine
end, exhaustion at a prompt, and execution error. `responses` counts recorded
inputs. `checkpointCount`, `coverage` and `firstDifference` summarize the run.
The per-feature coverage distinguishes a sampled value from a feature that
the selected game never exercised. The input resources can affect the outcome.

Each entry in `checkpoints` is self-contained. `response` counts inputs already
submitted and `record` is the inclusive zero-based lobby replay record index.
`batch` is the zero-based WASM process call, with −1 for the opening.
`events` contains ordered opcodes and raw payload bytes. `waits` identifies
each requested input, with decoded prompt kind, responder, candidates and
constraints from the raw core message. The two boards describe the state after
the **whole batch** and its refresh records. For example, the engine can already
include a chain link before the next message announces it to the client.

| Fields | Core source | Neos source and units |
| --- | --- | --- |
| Rule, LP, zone counts, face-up extra, active chain | Raw field info | Player life store and rendered life bar, card counts, chain card list. The current numeric rule has no maintained mat field. |
| Teams, active seat | Header seats plus tag-swap messages | Replay deck names and room player name. Duplicate names can make the active seat ambiguous. Each team uses one set of zones. |
| Turn number, turn side, phase, win and reason | Turn, phase, damage-step, battle and win messages | Mat turn and phase converted to wire phase bits. Seeking skips the victory dialog. |
| Slots and identity | Uncached card query lengths, code and packed locations | Store locations and card DOM attributes. MZONE has seven slots, SZONE eight including the field and pendulum slots. Piles retain sequence order. |
| Properties | Query code, effective alias, type, level, rank, attribute, race, link/markers, scales, signed ATK/DEF and base values | Current card metadata and original stat fields. Token type and the complete query status mask are preserved separately. |
| Relationships | Equip, unordered effect targets, ordered material codes, typed counters, owner, reason and reason card | UUID endpoints translated to their current addresses, overlay sequence and counter map. The public field query exposes material codes on the host. It has no independent material stat block. Sleeve owner has different semantics from original owner. |
| Battle, chain history and disabled zones | Ordered MSG events for attack, direct attack, cancel, chain creation, targets, solve, negate, end and field mask | Mat attack declaration, ordered chain entries, target UUIDs and place store. An activation location can outlive the physical card. Details such as an original effect description can be core-only. |
| Prompts and UI | Raw selection messages, including candidate identity and bounds | Replay skips interactive prompts. Store hint and phase command, DOM detail/preview flags, visible identity from the outward-facing card surface, and rendered card metadata are retained separately. |

`null` denotes an empty slot, absent endpoint or inapplicable event.
Zero is a value, including a zero status mask. An unknown card code is zero
in Neos. `not-exposed` identifies a field the collection layer cannot retain.
A `missing` value in a difference identifies an absent key or slot. The
`observations` objects describe layer-specific facts. DOM card identity is
diagnostic metadata and may include a known facedown card. Field orientation,
explicit reveal flags, display flags and the set-card preview describe different
aspects of visibility. The comparison also checks the outward-facing identity on
field slots and hands, and the top card in the main deck, graveyard and banished
pile. A known set spell/trap can display the replay preview.

### Life after lethal damage

In `13814.yrp`, controller 1 has 1,900 LP at record 792. A direct hit
for 2,000 leaves the signed field query at −100 for both the damage
and win records (793 and 794). Clamping the result to zero loses the
last 100 points of damage.

Apply the signed change once to the player's LP in the shared duel
handler. Live play, YRP and YRP3D playback, and seeking all use that
value. The life bar rolls to the stored total while the damage effect
shows the full hit. The win message still determines the result.

Compare the store and life bar independently with the signed query.
Both lobby comparisons and offline rechecks must flag a zero in either
reading when the engine reports −100. Verify all 581 checkpoints and
exercise the live dispatcher from both seats. In YRP3D fixture 5,
checkpoint 410 changes from 0 to −800 after a 2,800 hit against 2,000 LP.
Fixtures 3 and 4 still reach exactly zero.

### Released card identities

The engine keeps prerelease codes to preserve deck order. The lobby may show
the official code for the same card. Both snapshots keep their raw values.
For equality, the runner records the lobby's validated old-to-official
redirects in `releasedCardCodes`. A redirect must end at a card present in the
loaded release database. At each address, the comparator uses this table for
card codes, effective aliases, ordered material codes, chain card codes, and
numeric rendered identities. Slot order, visibility, stats and other values
keep their existing comparison rules.

Offline rechecks use the table embedded in the report. Older reports without
a table retain their original numeric comparisons. The regression fixture
exercises a prerelease deck through the lobby and rechecks a changed card,
a changed visible face and reordered cards at their original addresses.

Follow `firstDifference.index` to the checkpoint and use the JSON Pointer in
`path` to inspect both values. For rendered-card or life comparisons, the
expected value comes from the matching core card or player. Look at the prior
batch's `events` and the current record before editing a fixture. A failed
native replay can still yield a playable prefix. The diagnostic browser
dispatches the last acknowledged complete record prefix, preserves its boards
and reports the original error. When the client cannot render a board the
entry retains the core snapshot and its failure reason.

## Public reproduction and negative controls

```sh
node tests/fixtures/yrp-comparison/generate.ts ./fixture
npm run replay:compare -- ./fixture/zero.yrp --resources ./fixture --output ./zero.json
npm run replay:compare -- ./fixture/board.yrp --resources ./fixture/board-resources --output ./board.json
npm run test:replay-comparison
```

The generated puzzle uses actual engine effects for counter addition, removal
and clearing, ATK/DEF changes and recovery, a nonzero status bit, Xyz material
and two mandatory triggers. All of its checkpoints must agree. The
`long.yrp` fixture uses `long-resources/` and records 2,400 choices.
The Chrome regression checks every paired checkpoint in clean replays and
compares a copy of a passing puzzle checkpoint after independently changing
ATK, a nested counter and the actual visible card face. A battle regression
checks the attack declaration across damage-step entry and cancellation. For a small edited report, recompute the differences
and exit status with `npm run replay:compare -- edited.json --recheck --output checked.json`.
The offline recheck loads the supplied document into memory.

## Chain resolution checkpoints

At record 50 of 04010.yrp, the core has emitted MSG_CHAIN_SOLVED for
link 3 and still returns three entries in the field query. The replay
panel retains the third entry with its solved flag and has two links
left to resolve. The core can retain a solved entry across subsequent
batches, including a draw after the last link resolves.

At each existing batch boundary, compare unresolved links in field-query
order. Use the one-based link number from the core messages to identify a
solved entry. Keep the full field-query stack under
`coreState.observations.queriedChains` and compare the solved flags in
`chainHistory` through chain end. An unannounced entry in the field query
still participates in the comparison.

The same replay exercises two shared duel handlers. Confirming the identity
of a known card must preserve its queried stats. Negation can briefly
highlight a different link while the current link resolves. After that
feedback only the link with an outstanding MSG_CHAIN_SOLVING should retain
the resolving highlight.

Verify the solve boundary and the following batch in the comparison tests,
exercise the two messages through the browser dispatcher, and compare every
checkpoint of the original lobby import with the recorded resource set.

### A win during chain resolution

In `12744.yrp`, MSG_CHAIN_SOLVED at record 1778 finishes link 3. Links 1
and 2 (146746 and 73642297) are still active. At record 1779 MSG_WIN
declares player 0 the winner with reason 2. No further solve or chain end
arrives. The replay closes the chain panel and both histories clear, but
the field query still lists the two interrupted links.

The comparison worker derives the active stack from the field query and
the messages in each batch. Once MSG_WIN has set the result, report an
empty active stack and keep the full query in
`coreState.observations.queriedChains`. Do not infer a win from an empty
history, a stopped engine or a missing response. Before a result, keep
checking all unresolved links, including any the query exposes early.
This leaves live play, replay controls and the JSON format unchanged.
Offline rechecks still compare the snapshots stored in the input report.

Exercise both sides of the win boundary in the observer test. A replay
that retains a link after the win should still fail comparison. Import
the original YRP in Chrome and verify all 1,242 paired checkpoints,
including the two active links immediately before the result.

## Chain sources across a hand shuffle

In 33947.yrp two copies of the activating card are in the same hand. The
shuffle packet lists their codes in the new order. Only the local engine can
identify the copy that owns the chain link. Its field query stores the current
source address separately from the original trigger address.

When a process batch contains a hand shuffle, keep the queried chain sources
alongside the local YRP timeline. Associate them with the last core message of
the batch, once preceding moves and shuffles have taken effect. This preserves
the recording's indices and lets seeks replay the same correction. The replay
dispatcher can restore a missing source UUID by chain number and card address
before acknowledging that record. Subsequent moves already follow the UUID.
Live packets and imported YRP3D recordings have no local engine observation
and continue to clear hidden bindings on shuffle.

Compare the lobby import against the engine at all 232 boundaries. At records
208, 210 and 213 the source should move from hand slot 4 to hand slot 5 to
graveyard slot 2, with the trigger in hand slot 4 throughout. Exercise duplicate
codes, unobserved shuffles and replay seeking in regression coverage.

The same recording targets a spell/trap in slot 5 and sends it to graveyard
slot 3 at record 308. The core history stores the address from MSG_BECOME_TARGET.
Compare that address with the location Neos accepted when it bound the target.
Keep the UUID-based current target addresses in the Neos observations for
inspection after moves. The mat uses those UUIDs to draw the target indicators.

## Hand confirmation and chain target addresses in 24761.yrp

The hand differences in this recording first appear on MSG_CONFIRM_CARDS
immediately before a shuffle. The confirmation handler from #68 retains the
query data for a known card. Check the alias, rank, link rating and markers
through both operations using the original recording.

At record 175, compare the original target in monster slot 4 while the
current target binding points to graveyard slot 5. Verify all 176 checkpoints
and recheck an edited target slot to ensure that a wrong address is reported.

## Chain targets returned to the deck

In 20767.yrp, link 2 selects controller 0's graveyard slot 3 at record
118. Record 121 returns the card to deck slot 0. At records 121 and 123,
both histories should still list the graveyard address. The move clears
the live UUID binding so the mat can remove the target marker.

The shared duel dispatcher already stores the address from MSG_BECOME_TARGET
on the link. Exercise MSG_MOVE into the deck through the socket dispatcher
in Chrome and check both the historical location and the live binding.
For YRP playback, compare all three records from the lobby import against
ocgcore using the same card database and scripts.

## Chain sources returned to the deck

The graveyard card targeted by link 2 in 20767.yrp also activated link 1.
At record 121 the move into the deck clears both UUID bindings. The target
marker should disappear, but the local engine still identifies the source
of link 1 in deck slot 0.

Use the same batch-end field query that identifies a chain source after a
hand shuffle when a move returns a card to the main deck or the deck is
shuffled. The local replay timeline carries the source addresses by chain
number, so playback and seeking can recover the UUID at the new slot.
At record 134 the deck is shuffled while link 1 is still active. Refresh
the shuffled player's deck even when the bytes match the previous query,
as the shuffle handler clears card data in every slot. Live
and recorded network packets still clear hidden bindings. The trigger and
the target history keep their original addresses.

Exercise a resolving source moving from the graveyard to the deck in the
synthetic lobby comparison. For the original recording, check the first
link's source on both sides at checkpoint 74 (batch 75, response 24, record
121) and check the second link's target history at the same boundary.

## Chain sources returned to an occupied Extra Deck

In 20597.yrp, link 1 resolves from player 0's monster slot 2. At batch 470
(response 197), card 5559570 returns to Extra Deck slot 10. Its source
must stay there through batch 486, while the trigger remains at monster
slot 2. Compare all 615 lobby checkpoints with the local engine, including
the solve and chain end that follow the return.

The local YRP engine already observes moves into either deck. After the
shared move handler clears the binding, the replay dispatcher restores it
from the queried address for that link. This also works during seeking.
Live and YRP3D packets have no such observation and keep their existing
hidden-card handling.

Start the synthetic board with a copy of the resolving Xyz in Extra Deck
slot 0. Check the source at slot 1 on return, when its material leaves,
and when another copy enters the pile. Then follow it as a material under
the new host. This distinguishes the moving card from the first matching
code. Recheck the return with a missing source and with the wrong copy.

## Activation negation without a solve message

In 09560.yrp the engine announces that link 1 was negated, then starts
resolving it at record 547. The link is still present at that checkpoint.
The field query drops it at record 550, before chain end at 551. In
26356.yrp the engine drops link 2 when link 1 starts resolving at record
298. Neither transition includes MSG_CHAIN_SOLVED for the negated link.

Use the local engine's batch-end chain observation to determine when a
negated activation has left the stack. Preserve an observed empty stack
and distinguish it from a frame without an observation. Attach the query
to the existing timeline so seeking repeats the transition without
inserting a synthetic solve message. Apply it after dispatch,
while the replay is current and before render confirmation. Reuse normal
link completion to remove the trigger and its place index, stop the
resolving highlight and keep the numbered entry, negation and targets
until MSG_CHAIN_END. Effect negation alone follows normal resolution.
Live and imported YRP3D packets lack the local field query and keep their
message-driven behavior.

The independent core observer reads the raw field query. Once a resolving
activation-negated link is absent, its history must also show completion
even if the explicit solve message was skipped. Keep the queried stack,
the comparison of all history fields and the raw event list available for
diagnosis.

Check both full lobby imports, including the adjacent records and the
second disappearance at record 585 of 09560.yrp. Cover empty observations,
normal solves, effect negation and the transition to a lower link with
automated tests. A deliberately stale link must still fail comparison.

Two later batches of 26356.yrp also need the local field query. At record
437 the resolving monster returns to the Extra Deck. Recover its source
by address just as for a return to the Main Deck. At record 489 a shuffle
of the only remaining hand card resets its attributes even though its
query bytes have not changed. Invalidate that player's hand snapshot on
shuffle so the usual zone refresh restores the queried values. That extra
update advances subsequent record numbers by one. Compare by batch and
response across builds when a refresh adds a record.

## Three cards in the same order after a hand shuffle

At checkpoint 169 of 21221.yrp (batch 170, response 62) the engine shuffles
player 0's hand and deck. The three hand cards stay in their previous slots.
The shared shuffle handler clears temporary properties and restores database
values. Even when the next hand query is byte-for-byte identical, playback
needs a fresh MSG_UPDATE_DATA to recover the engine's alias, rank, link
rating and link markers. Zero is a queried value for the last three fields.
The extra refresh moves the end of this batch from record 234 to 235.

The local YRP engine already invalidates the shuffled player's cached hand
snapshot before the batch refresh. Keep that correction in the local engine.
Matching cards by code in the shared handler could carry attributes across
different copies and leak hidden information in live duels or YRP3D playback.

Exercise the unchanged three-card order in the synthetic lobby comparison.
Check the values before the shuffle, at the end of the batch and at the
following checkpoint. Include an alias that differs from its printed code.
Check that a reset alias and missing zero-valued properties still produce
individual differences. Compare the original lobby import at all 1,385
checkpoints using batch and response to account for added refresh records.

## Attack declarations after a participant moves

In 20694.yrp the attack at record 1055 points from controller 0's monster
slot 5 to controller 1's monster slot 0. The target returns to the deck in
the batch ending at record 1059. The arrow disappears immediately, but
the engine sends no new declaration or cancellation in that batch. Reading
the arrow as the declaration loses the target for checkpoints 765 through 775.

Keep the accepted MSG_ATTACK on the mat alongside the UUIDs used by the
arrow and the duel Agent. The decoder supplies independent locations for
each message. Save those locations only after resolving the participants.
Moving either card clears the presentation, including its UUIDs, without
following the card into a hidden zone or converting the attack to a direct
attack. The existing attack reset points clear both states, including on
battle, cancellation, damage-step end, phase changes and replay rebuild.
A new attack replaces the previous declaration.

Read the declared addresses and direct flag for the report's attack field.
Keep the current arrow binding in the Neos observations. The independent
core decoder and field comparisons stay unchanged. Live games and both
replay formats use the same handler and retain their current visuals.

Verify the movement through the socket dispatcher in Chrome, including
the absence of the arrow, the end of the damage step and a subsequent
direct attack. Compare all 781 lobby checkpoints and check that record
1074 clears the declaration and record 1076 shows a direct attack from
slot 2. An incorrect historical slot must still fail comparison.

## Closing the comparison browser on macOS

After about 20 seconds, installed Chrome can start GoogleUpdater with
inherited stdout and stderr. The updater can outlive Chrome. Node waits for
those pipes to close before emitting the child process close event that
Playwright uses to finish browser cleanup. The same wait affects both a
successful comparison and a reconstruction error after report publication.

Launch the same stable Chrome through a private macOS exec script that
redirects only its output streams. Keep the browser PID, Playwright control
pipes, launch arguments and updater behavior intact. Other platforms keep
the normal channel launch. Keep bounded parallel browser and Vite cleanup
as a last resort for an actual stalled close.

On Ctrl-C during inspection, stop the page, drain accepted writes and publish
the partial error report before returning 130. Preserve completed results
during teardown. Verify long equal and interrupted reconstructions, a real
signal during collection and the existing synthetic lost-close case. No
changes to input responses, resources, gameplay or comparison rules.
