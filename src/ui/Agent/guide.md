# Neos CDP API reference

Desktop Chrome, same tab, main world. Use Runtime.evaluate with awaitPromise
and returnByValue true, e.g. window.neosAgent.navigate("/build").
Async signatures show resolved values. ? marks optional fields.

## window.neosAgent — navigation

help() -> string[]
  Join with "\n" for this reference.
status() -> {page, loaded, connection, deckName, canNavigate, canEdit, duel}
  Path, app readiness, connection phase, selected local name or null,
  navigation, editing and duel API availability.
listRoutes() -> string[]
  "/" home, "/build" editor, "/match" lobby, "/for-agent" reference.
  Session events control /waitroom, /duel and /side.
async navigate(path: string) -> string | null
  Switches without reload. Returns the committed path. Requires a listed
  path and canNavigate (idle, disconnected, clean draft). Works before loaded.
stop() -> void
  Cancels automation. A pending save may finish. Escape also returns control.

## window.neosAgent — local decks

Wait for status().canEdit on /, /build or /match.
Deck = {deckName: string, main: number[], extra: number[], side: number[]}.

async listDecks() -> string[] | null
  Local names. [] means no decks.
getDeck(name: string) -> Deck | null
  Reads a copy without selecting it.
searchCards(query: string | number) -> Card[]
  Up to 24 non-token matches by name or effect. Numbers and digit strings
  match exact codes. searchCards("15025844") finds Mystical Elf.
  Card = {code, name, effect, zone: "main" | "extra", attack?, defense?}.
  [] means no matches or unavailable data. Skip search for known codes.
async buildDeck({deckName, main, extra?, side?}) -> Deck | null
  Creates and selects. Fresh nonblank name (max 80), numeric codes in the
  right sections. Main 1–60, extra and side 0–15 each (default []).
async selectDeck(name: string) -> Deck | null
  Selects an existing deck by name.

## window.neosAgent — rooms

listBots() -> {deck, name, label}[]
  AI opponents. Use deck as bot.
async joinRoom({deckName, mode, bot?, first?}) -> string | null
  Opens a room. Returns roomId. Requires canEdit and the selected nonempty deck.
  "practice" uses fixed AI without shuffling or deck checks.
  "ai" accepts an optional bot. "training" prepares automatically and
  accepts first (boolean, default true).
async waitForAction(roomId: string) -> {action, requestId?} | null
  Next prompt after joining or submitting. One wait at a time. Use its string
  requestId once as id for the matching method. Steps can repeat or be skipped.
  Action "duel" hands off to window.neosDuelAgent.

ready(id) -> Receipt
  Uploads the deck and signals readiness.
start(id) -> Receipt
  Starts play when the host is prompted.
chooseHand(id, "rock" | "paper" | "scissors") -> Receipt
  Plays rock-paper-scissors.
chooseTurn(id, "first" | "second") -> Receipt
  Selects turn order.

Receipt = "submitted" (local send), "rejected" (invalid or failed)
or "unknown" (delivery uncertain). Only wait again after "submitted".

## window.neosDuelAgent — Main Phase

Training and controlled AI single games only.

observe() -> Decision | null
  Starts or reads direct play. Returns a player-view snapshot.
async waitForDecision(previousRequestId?: number) -> Decision | null
  Without an ID, starts play and returns the current or next decision.
  After "submitted", pass the previous requestId to await a fresh one.
act({requestId, revision, actionId}, expiresAt?) -> "submitted" | "rejected"
  Synchronously submits one choice. Optional Unix deadline in ms.
  "submitted" confirms local submission only. Check the next snapshot.
stop() -> void
  Ends control. So do phase changes, unsupported prompts, disconnects and timeouts.
attach("observe" | "play") -> handle | null
  Optional exclusive handle retained in-page. Same four methods plus a
  stopped promise for the reason. Observe mode permits one read only.

Null means unavailable, invalid or interrupted. On null, rejection, uncertainty
or takeover, stop without resending or reattaching. Leave the tab open.

## Decision — reading the board

self is your side even with perspective "second". actor takes the current turn.
Reduce the opponent's life points (life) to zero to win. seconds is time left
or null. phase MAIN1 precedes combat and MAIN2 follows it.

counts gives hand, deck and extra sizes. cards shows visible information.
- HAND holds cards in hand. DECK is the draw pile. EXTRA holds special
  monsters. GRAVE holds used or destroyed cards. REMOVED means banished.
- MZONE holds monsters. SZONE holds Spells and Traps. sequence starts at 0.
  MZONE[2] is the middle of five main monster slots.
- code identifies a card design. id tracks a visible copy until shuffled
  or hidden. A face-down card can lack both. Never infer hidden identities.
- position includes facing and battle stance. attack and defense are combat
  stats. Materials are cards attached to a monster in its slot.
- effect is card text. chains tracks responding effects and whether they
  resolved. events lists recent moves.

## act — commands and expected results

prompt "idle" asks for a command. actions lists supported {id, description}
pairs. These labels begin descriptions. Submit only a current offered ID.
requestId identifies the prompt. revision identifies its board version.
Both are numbers. actionId is the string id of the chosen action.

SUMMON — Normal Summon from hand, usually face-up in Attack Position.
  Expect a slot choice or a monster in MZONE. A Tribute requires giving
  up a monster. Let the player handle such extra choices.
MSET — Set a monster face-down in Defense Position in MZONE. Normally you
  get one Normal Summon OR monster Set per turn.
SSET — Set a Spell or Trap face-down in SZONE. No effect yet. Traps usually
  cannot activate that turn. Jar of Greed draws one only on later resolution.
ACTIVATE — Play a Spell, activate a Trap or use an effect. Read the card.
  You may have to pay a cost or choose a target first. Effects can be
  negated. Pot of Greed spends one card from hand and draws two on resolution
  (normally +1 hand card).
SHUFFLE hand — Reorders the hand without drawing. Read fresh IDs.
PHASE battle — Requests combat. Usually unavailable on turn one.
PHASE end — Requests the End Phase, skipping remaining combat. End effects
  may resolve before the next turn. Both phase changes end control.

prompt "place" asks for one slot with a new requestId.
PLACE self MZONE[2] — Chooses that slot for the pending action. Match the
  offered side (self or opponent), zone and index.
CANCEL placement — Declines placement when offered. No rollback of prior sends.
prompt "waiting" has no action to submit.

## Example — summon a monster and prepare a Trap

Suppose snapshot s offers {id:"a41_2", description:"SUMMON c3 圣精灵 self HAND[1]"}.
c3 is the copy of Mystical Elf, HAND[1] its source, a41_2 the action ID.
With chosen set to that entry, submit

window.neosDuelAgent.act({requestId:s.requestId, revision:s.revision, actionId:chosen.id})

After "submitted", await window.neosDuelAgent.waitForDecision(s.requestId).
Each arrow needs a fresh snapshot and IDs. Never reuse the sample IDs.

SUMMON Mystical Elf -> PLACE self MZONE[2] -> SSET Jar of Greed
-> PLACE self SZONE[0] -> PHASE end

Expect a face-up monster and a face-down Trap. Follow the actual prompts
if placement is automatic. Special Summons, position changes, attacks,
target selection and chain responses require the player.
