# Direct CDP control through the end of a duel

[Setup](../agent/README.md) · [API](../src/ui/Agent/guide.md)

## Goal and scope

Players can delegate one training or controlled AI game in desktop Chrome.
The same controller must see decisions through battle, the opponent's turn,
chains, local confirmations, and later turns. The existing main-phase API
and one-read handles remain usable. No automatic policy chooses attacks,
targets or optional effects. Players retain manual controls and Stop.
There is no new wire protocol, model account, ranked matchmaking, replay
control, sideboarding or automatic reconnection.

## Lifetime

Preload routes before checking takeover and dirty drafts. Returning to the
lobby ends the room and resumes edits. Ready may start play, so upload once.
An AI request cannot authenticate an opponent. Bind control to the live
document, connection generation, confirmed local seat and perspective.
Decide which prompts to publish from the prompted player, independently of
whose turn it is. Retire the previous request before presentation awaits.
Keep the session while the server progresses, including on a retry with
fresh IDs. End it on game result, player intervention or loss of session
identity. A result or terminal event without a winner invalidates answers and releases any waiting
dialog before its presentation reaches the message queue. The server owns the game clock. Never fabricate a move to beat it.

## Decisions

The dispatcher and existing dialog owners publish only offered choices.
The bridge projects primitive player-visible facts and locally held
callbacks. Use public field slots and visible copy IDs to describe attack
and chain targets. Snapshot each yes/no title before opening the dialog.
Closing animations must not edit the next request. Initialize modal
preselection before publication. A single immediate answer keeps the
same label and revision while the UI renders. Never expose socket responses or infer hidden cards from caches.
Recheck request, revision, choice and optional caller deadline before
dispatch. A new request invalidates prior IDs even for identical prompts.
Check the browser's online flag as well as the connection store before
applying an answer. If the browser is offline before the store catches up,
leave the original selection available for the player after reconnection.
Local steps such as choosing materials publish another decision without
sending an incomplete answer. Existing selection rules, DuelChoice,
ActiveActionProcess and placement helpers own validation and submission.
Keep option picks and sort order in a single list owned by the request.
Both input paths see the same response values in pick order. Takeover
retains pending edits. A new prompt starts empty without an edit event.
Preserve manual prompt ownership on takeover. Exclude replay and spectator
flows. Filter nested fields again in the CLI and drain work before detach.

## Identifying the initiator

Attribute each accepted input at the shared business operation. The UI
defaults to `human`. A validated `act()` supplies `agent` internally.
Ignore extra answer properties. Keep the existing command source
(`idle` or `battle`) separate. Never infer the initiator from the active
session, the turn player or the previous input.

Client features can subscribe to `onDuelAction` in `src/stores/duelAction.ts`.
Each notification contains only the initiator, prompt kind and stage.
An `edit` changes a pending choice. A `submit` completes one decision,
including local confirmations. For example, an agent can pick a material
and a human can submit it after takeover. Ignore stale answers, failed
sends, automatic responses, initial preselection and dialog cleanup.
Once a send succeeds, preserve its receipt and initiator even if local
cleanup has already reset or replaced the dialog. Only close the original
request. Keep the metadata out of packets, persisted data and the public API.
This identifies the input path. Automation clicking UI controls counts
as human input. It provides no authentication guarantee.

## Verification

Test legal choices, exact packet counts, multi-step validation, private
identity, stale replies, opponent-turn effects and player takeover. Check
manual dialogs and replay regression. Start through /for-agent, play a
controlled game to the server result, and capture public decision evidence.
