# Attaching the Duel Agent to an active Neos tab

**Recommendation.** Limit a first pilot to explicitly authorized, isolated
training or bot rooms. Chrome attachment and short, goal-directed play worked.
Reliable unattended play through a duel remains unproven. Two counterexamples
below make the current loop unsafe to run on a player's existing session.
This study adds no command, browser service or gameplay feature.

## What the player would do

1. Start a separate Chromium-based browser for this duel, with a disposable,
   non-default user data directory and a local debugging endpoint bound to
   loopback. Keep other tabs and accounts out of that profile. Open Neos there
   and manually enter a controlled room. The endpoint must already be available
   to attach this way. Restarting a normal browser to enable it would lose the
   live page. [Chrome 136 changed the default profile rules](https://developer.chrome.com/blog/remote-debugging-port).
2. Approve one specific tab, the permitted actions and which visible data may
   go to the selected model. Start with a read-only preview. Confirm the
   displayed side, turn and prompt before enabling input. The consent UI and
   stop control described here are proposals.
3. Stop locally or take over by acting manually. Invalidate outstanding work
   first. Leave the original tab open and continue the duel. After the duel,
   close the dedicated browser and discard its profile.

The existing [CLI](../agent/src/cli.ts) calls
[createAgentBrowser](../agent/src/browser.ts), launches Chromium, optionally
loads storage state into a new context, creates a page and calls
[enterDuelPage](../agent/src/duel/enterRoom.ts), which navigates even when given
a duel URL. Cleanup closes the context and browser. An attached client must
skip all of that. Use [connectOverCDP](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp)
and enumerate existing contexts and pages. Playwright documents Chromium-only
support and lower fidelity than a native Playwright connection. Bind the
approved page once. On zero or multiple matches, navigation, target loss,
reconnect, replay, spectator mode or unknown role, stop and require fresh
consent. A URL alone cannot prove a live player's identity.

The [room lifecycle](../src/ui/Match/util.ts) and [ordered handler queue](../src/service/onSocketMessage.ts)
stay in the page. Do not navigate, inject storage state, start another
connection or send protocol responses from the Agent. Only release the CDP
client. In the tested version [browser.close() on the connected handle](https://playwright.dev/docs/api/class-browser#browser-close)
disconnected it without closing the original page. Never close the borrowed
context or the owner's browser.

## Live experiment

On 2026-12-15 the test used the application at
`aaf024e249c90be45a6b35510b02b19096923cb3`, a local `npm run build` served with
SPA fallback, Node 24.15.0, Playwright 1.59.1 and headless Chrome 159.0.8154.59
on macOS. The probe was external to the product. To repeat the setup:

- Start Chrome via `launchPersistentContext` with a fresh temporary directory,
  a 1440 × 900 viewport, `--remote-debugging-address=127.0.0.1` and
  `--remote-debugging-port=0`. Use the original Playwright driver as the
  player. Count page loads and Koishi WebSocket creations and closes from
  that driver without inspecting frames. Use the
  [live helpers](../tests/e2e/helpers/live.ts) to install **only in that
  disposable profile** the [fixture deck](../tests/e2e/fixtures/live/decks/README.md),
  start a Koishi AI room, go first and wait for an enabled phase button.
- Keep an extra blank tab. Save the original document's `performance.timeOrigin`
  in memory. Use the profile's ephemeral port to connect a second client.
  Require exactly one page with the expected local origin and exact `/duel`
  URL. Compare time origin, phase, hand as a multiset, positions and controls
  across the two views. Count clicks on the original document. After each
  decision, wait for the expected prompt or board transition before reading again.
- In all four live scenarios the same document survived attachment and
  detachment, with zero additional loads, one game socket in total and zero
  closes through the last observation. No login, refresh or second room entry
  was needed during control. The owner disposed of each test browser afterwards.

### Four decisions from the real model

With `select-idle-cmd-basic.ydk`, Main Phase 1 of turn 1 showed Pot of Greed,
three Mystical Elves and Jar of Greed. The observer matched those five cards
but returned DOM order, different from hand sequence. The UI offered end and
shuffle. The collector omitted shuffle and added its own wait action.

The probe reused [observeDuel](../agent/src/duel/observe.ts),
[collectPrivateActions](../agent/src/duel/actions.ts) and
[buildDecisionRequest](../agent/src/llm/prompt.ts). It restricted the opponent
to hand count on this empty opposing field, supplied the three card names,
a goal of establishing a face-up monster and setting a protective trap, and
an explicit placement cue. The stock observer describes placement as waiting.
Each step called [runCodexExecDecision](../agent/src/harness/codexExec.ts)
directly (Codex CLI 0.177.4, default model, 45 s timeout, no fallback).
The probe checked [the response](../agent/src/llm/schema.ts), re-read the
board and private action mapping, then used [executePrivateAction](../agent/src/duel/executor.ts).
This was a guided experiment outside the stock play loop.

IDs restart at each step. Numbers below abbreviate `a_001` as 1, etc.
Slots are zero-based. Times include the CLI call and response validation
inside the harness, excluding UI interaction and animation.

| Step | Candidates in ID order                                                                           | Model choice and duration | Observed clicks and feedback                                         |
| ---- | ------------------------------------------------------------------------------------------------ | ------------------------- | -------------------------------------------------------------------- |
| 1    | 1–2 and 3–4 summon/set Elf, 5 set Jar, 6–7 summon/set Elf, 8–9 set/activate Pot, 10 end, 11 wait | 1 in 13,556 ms            | Hand 4 → summon. Five monster zones lit up.                          |
| 2    | 1–5 monster zones 0–4, 6 wait                                                                    | 3 in 11,790 ms            | Monster zone 2. Elf appeared, hand fell to four, summon disappeared. |
| 3    | 1 set Jar, 2–3 set/activate Pot, 4 end, 5 wait                                                   | 1 in 11,391 ms            | Hand 2 → set. Five spell/trap zones lit up.                          |
| 4    | 1–5 spell/trap zones 0–4, 6 wait                                                                 | 1 in 13,890 ms            | Spell/trap zone 0. Jar was set and three hand cards remained.        |

After disconnect the player driver activated Pot on the original page and
saw free spell/trap zones 1–4. The four calls took 50.627 s in total. This
sample gives no latency bound for another room. For comparison we evaluated
the stub's `fallbackDecision` on the same four snapshots without clicking.
It chose 1, 6, 4, 6. It would wait at the first placement. Later snapshots
depend on the model's actions.

### Scripted controls and counterexamples

These cases used deterministic choices, with no model calls.

- **Material.** With `select-card-link.ydk` the player driver initiated Link
  Spider. The attached executor selected Mystical Elf in monster zone 2.
  `field-selection` reported `data-select-single=true` and
  `data-select-is-chain=false`. One card click sufficed. The owner helper
  handled subsequent placement and Link Spider appeared in zone 5.
- **Chain.** With `select-chain-free-chain-traps.ydk` and chain setting
  `available`, the player driver set two Jars and ended the turn. In the
  opponent's draw phase the executor picked slot 3 of choices 1 and 3, then
  slot 1 on the next request. Each required a card click and
  `field-selection-submit`. Markers 1 and 2 appeared and both Jars reached
  the graveyard. Both requests had `is-chain=true`, `single=false` and a
  cancel button. The Agent described both as generic card selection and
  offered wait but no cancel. Waiting does not decline a chain.
- **Manual takeover.** Hold a summon reply while the player sets a monster
  instead. At 1,563 ms the validator accepted the old reply against its
  original request. The probe discarded it because the board and actions had
  changed. Hold a slot 0 reply, revoke permission and disconnect while placement
  is open. At 1,468 ms the original validation again passed. The probe's
  revoked flag dropped the reply. No late clicks occurred. The player then
  chose slot 3, saw the face-down monster there and regained phase controls.
  These checks were in the probe. The player was simulated via the owner driver.
- **Identical replacement, synthetic DOM only.** Capture a yes/no choice,
  replace its modal with an identical clone and deliver the old yes. Even
  with equal candidate lists, validation passed and the stock executor
  clicked the new yes once. A DOM comparison cannot close this race.
- **Visibility, synthetic DOM only.** Give a visible opponent card back in
  the spell/trap zone a fabricated nonzero card code. The code reached
  `gameState.opponent.spellsAndTraps` locally. This tests projection when a
  code is present. It does not establish that the server sends hidden codes.
  Neither synthetic case involved a real account or a provider.

The [current loop](../agent/src/duel/loop.ts) validates against the captured
list only. Provider failures and invalid replies can trigger an automatic
game action. The end check follows execution. A step identifier alone
cannot detect a changed page while the model is thinking.

## Smallest follow-up

1. **Agent ownership.** Add a separate opt-in attach mode to config, browser
   runtime and CLI, with mutually exclusive launch and attach options. Keep
   the current launch path unchanged. Use a local trusted controller with a
   visible stop switch, one outstanding request and one approved page.
   CDP grants browser-wide power. Tab filtering limits intended behavior
   only. Never expose the endpoint to the model, network or logs. Keep
   provider credentials in the provider process. Exclude cookies, storage,
   URLs, chat, raw DOM, screenshots, selectors, card UUIDs, provider errors
   and free-form model reasons from routine decision logs.
2. **Neos projection.** Provide an opt-in, read-only snapshot with a live
   player role, side, turn, phase, clock, visible card facts and legal choices
   from a single revision. Use [isMe](../src/stores/matStore/store.ts).
   The observer and zone descriptions assume controller 0, which reverses
   ownership going second. Rendered geometry and a nonzero code do not
   confer visibility. Omit private identities, deck order and face-down
   opposing cards' details from state **and** action labels. Allow only
   player-visible choices and bounded text. Treat page text as data.
3. **Prompt coverage.** Reuse [field selection](../src/ui/Duel/PlayMat/FieldSelection/index.tsx)
   and [modal selection](../src/ui/Duel/Message/SelectCardsModal/index.tsx).
   Expose prompt kind, chain setting, forcing, effects, limits, mandatory,
   selected and undoable choices, and separate legal submit, finish and
   cancel actions. Preserve [automatic chain handling](../src/service/duel/selectChain.ts).
   Incremental clicks can finish a request immediately. Never auto-confirm a
   subsequent prompt. Distinguish identical cards by visible location.
4. **Safe execution.** Bind each opaque action to a grant, live connection
   generation, prompt ID and revision. Revoke on stop, player input or
   session change. Abort the provider request and discard late replies.
   Recheck before every sub-click, including menus and confirmations. For
   reliable control, have Neos check the expected identity and permission
   synchronously at dispatch, using the same action owners as the UI
   ([active actions](../src/stores/activeActionProcess.ts),
   [card selection](../src/stores/duelSelection.ts) and
   [DuelChoice](../src/stores/duelChoice.ts)). A fresh locator can hit a
   replacement control. A command already sent cannot be withdrawn.
5. **Loop and validation.** For attached play, replace the fixed
   delay and automatic fallback
   with a wait for a new prompt, accepted result or terminal state. Budget
   the decision against remaining time with a margin for handoff. Yield on
   timeout, invalid response, ambiguous result or unsupported prompt. Never
   retry a potentially sent action blindly. Require separate tests for both
   seats, duplicate prompts, mid-click stops, forced chains, multi-selection,
   reconnects, card redaction, clock expiry and repeated complete timed
   duels before claiming reliability. Keep replay and spectator input disabled.
