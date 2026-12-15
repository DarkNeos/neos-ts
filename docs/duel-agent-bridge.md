# Borrowing a live duel for one Main Phase

The launch client navigates and infers actions from rendered cards. A controller
number alone cannot identify the player going second. Equal-looking prompts
can be different server requests. Card backs sometimes retain metadata. The
attach client therefore borrows a document and asks the game for a decision.

## Consent and ownership

The player uses an isolated desktop Chrome profile. On an eligible local
player prompt in training, single player or an explicit srvpro AI room the
toolbar offers separate, temporary read and play permissions. Consent belongs
to one document, UI container, connection generation, room seat and engine
perspective. It is consumed once. No grant is persisted. CDP itself grants
browser-wide privileges, so use a trusted local process and an isolated profile.
The room mode is a client-side restriction based on the requested AI rules.
It cannot authenticate a remote server or prove its opponent is a bot.

The CLI lists page targets on the local CDP port. It matches an exact
origin and /duel path and connects directly to that page's debugger.
A browser-wide connection can change unrelated tabs' focus, media and
download settings. The client rechecks the unique target before submitting
and invokes only the original grant's remote object. It never creates
a page, changes storage, reads browser credentials, navigates, or opens
a game socket. It disconnects the page debugger after stopping the grant.
The separate Playwright launch commands keep their existing behavior. Switching to the terminal with Command+Tab or Alt+Tab
preserves the grant. Duel input revokes it. A failed or timed out attachment
or stop call causes a nonzero CLI exit and directs the player to check the
Stop button. A missing handle cannot be recovered by consuming a new grant.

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
the attachment deadline before consuming a grant. The local CLI bounds the
two target checks, provider and CDP submission together. Its absolute deadline is also checked in
the document in case Chrome resumes after the CLI stopped waiting.
Interrupt handlers cover both modes from connection through cleanup.
A queued acquisition waits for its handle or original deadline so the CLI
can revoke consent before disconnecting. Interrupting a queued submission
prevents the next step. The CLI reports the
uncertainty and waits for the current receipt or deadline. Compare the grant,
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
outcome and revokes the grant without retrying. Wait for the next prompt or phase transition,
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
