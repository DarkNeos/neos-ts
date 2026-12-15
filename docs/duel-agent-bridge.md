# Borrowing a live duel for one Main Phase

The launch client navigates and infers actions from rendered cards. A controller
number alone cannot identify the player going second. Equal-looking prompts
can be different server requests. Card backs sometimes retain metadata. The
attach client therefore borrows a document and asks the game for a decision.

## From the deck editor to a decision

A player can also ask the same harness to start in the lobby or editor.
The desktop page publishes window.neosAgent on the SPA document. It searches
the loaded card database, reads local decks, creates a new local deck or
selects an existing one. A save uses the library's insert path and never
overwrites an existing name or discards an edited deck. Ordinary deck rules
remain server decisions. Practice supports incomplete fixture decks.

joinRoom uses configured AI servers and the normal connection lifecycle.
It returns a room identifier for waitForAction. Each actionable waiting-room
state supplies one short-lived request for ready, start, hand or turn choice.
The UI and API use the same handlers. Explicit Ready uploads the selected
deck once. Some AI rooms can start on upload alone, so a failed follow-up
ready signal has an unknown outcome. A failed hand or turn send cannot
advance the local stage. Each new server prompt retires its predecessor,
including an identical prompt. Invalid choices for the live request end
control. The fixture room uses the deterministic
AI rules for repeatable openings. Training instead reuses the existing
automatic preparation path. A duel notification leads to the four direct
methods below. No room or deck API can send arbitrary packets, change the
target host, expose credentials, enter matchmaking or answer a duel choice.
Manual input, loss of the room or a timeout cancels pending automation.

## Direct harness access

The player starts an isolated desktop Chrome profile with a loopback debugging port
and asks their CDP-capable harness to use one exact Neos duel tab. That choice
is the authorization. There is no Neos approval step, CLI requirement,
provider setup, or built-in policy for a harness making its own choices.
Chrome owns the debugging endpoint. Neos opens no listener. Any script already
running in the page can also call the public API. The API cannot authenticate
the harness or distinguish CDP from other JavaScript in the same document.
Only use trusted pages and tools. CDP itself can access the entire profile.

A supported local Main Phase prompt in training, single player or a controlled
srvpro AI room publishes window.neosDuelAgent. Its four methods work across
independent Runtime.evaluate calls in the same document. The first observe()
or waitForDecision() starts a session and shows Stop. act() never starts one.
An explicit attach(mode) instead reserves one private handle for a controller
such as the optional CLI. A direct session and an explicit handle cannot both
own a prompt. Neither path requires interaction with a Neos menu.

A session belongs to one document, UI container, connection generation,
room seat and engine perspective. A new session rotates request IDs. A
retired entry cannot reopen itself or follow the next prompt after takeover.
Continuation waits only accept the current or last submitted request of
their own session. They cannot start or follow a replacement session. The player
may stop or take manual control at any time. The room restriction uses the
requested AI rule, which cannot authenticate a remote server or prove its
opponent is a bot.

The CLI lists page targets on the local CDP port. It matches an exact
origin and /duel path and connects directly to that page's debugger.
A browser-wide connection can change unrelated tabs' focus, media and
download settings. The client rechecks the unique target before submitting
and invokes only the original session's remote object. It never creates
a page, changes storage, reads browser credentials, navigates, or opens
a game socket. It disconnects the page debugger after stopping the grant.
The separate Playwright launch commands keep their existing behavior. Switching to the terminal with Command+Tab or Alt+Tab
preserves the session. Duel input revokes it. A failed or timed out attachment
or stop call causes a nonzero CLI exit and directs the player to check the
Stop button. A missing handle cannot be recovered by starting a new session.

## Decision boundary

The ordered dispatcher invalidates old input before awaiting presentation.
Idle and single-zone prompts publish only after their existing owners have
populated all choices. The bridge does no protocol decoding. It observes the
current prompt immediately, then wakes on publication or cancellation.
The controller serializes provider requests. No action follows timeout,
invalid output, retry, unsupported input, player takeover, or loss of identity.
Existing automatic non-interactive game rules such as the player's chain
setting continue to run. Interactive chains go to the player.

The projection is a detached allowlist. It derives sides from the game view,
assigns short identifiers to visible instances, bounds effect text, reduces
hidden hands and decks to counts, and omits identities on card backs.
History contributes operation and side only. Candidate text uses the same
projected card. Only semantic facts and opaque choices cross the model
boundary. Diagnostic logs omit provider errors, reasons, URLs and raw stores.

A request has a fresh identity even for identical choices. A connection
or seat change retires the prompt even before consent. The browser checks
the attachment deadline before starting a session. The local CLI bounds the
two target checks, provider and CDP submission together. Its absolute deadline is also checked in
the document in case Chrome resumes after the CLI stopped waiting.
Interrupt handlers cover both modes from connection through cleanup.
A queued acquisition waits for its handle or original deadline so the CLI
can stop the session before disconnecting. Interrupting a queued submission
prevents the next step. The CLI reports the
uncertainty and waits for the current receipt or deadline. Compare the session,
request, revision, projected board and currently offered action synchronously
at submission. Clock ticks do not change the position revision. A running, finite player
clock reserves two seconds for manual takeover, including while waiting
for feedback. Only a new prompt or phase change following a positive receipt
can confirm progress. Direct card
commands and phase changes use ActiveActionProcess. Placement uses the same
selection and send path as a board click. A failed send rolls back the final
selection. Consume the decision before sending.
A positive send is local only. A later cleanup failure cannot undo a
completed socket send. An exception during submission has an unknown
outcome and ends the session without retrying. Wait for the next prompt or phase transition,
without resending on silence. Combat, chained choices, multi-card effects and
play across turns are outside this pilot.

## Verification

Exercise stale and duplicate responses, timeout, stop, unsupported choices,
hidden metadata, target ambiguity and revocation in tests. Against a controlled
AI with the select-idle-cmd-basic fixture, compare both perspectives with
the board, summon Mystical Elf, set Jar of Greed, choose zones, leave Main
Phase and verify Pot of Greed separately. Check document and socket continuity,
absence of Agent clicks and manual continuation. Run Agent, unit, selected
Chrome and live suites, type checks, lint and build. See the
[operator guide](../agent/README.md) for a local trial.
