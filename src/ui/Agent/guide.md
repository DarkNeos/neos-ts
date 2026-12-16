# Neos CDP API reference

Desktop Chrome, same tab, main world. Use Runtime.evaluate with awaitPromise
and returnByValue set to true, e.g. window.neosAgent.navigate("/build").
Async signatures show resolved values. ? marks optional fields.

## window.neosAgent — navigation

help() -> string[]
  This reference, split into sections. Join with "\n" to read /for-agent.

status() -> {page, loaded, connection, deckName, canNavigate, canEdit, duel}
  Current path, app readiness, connection phase, selected local deck name
  (or null), navigation and editing availability, and duel API availability.

listRoutes() -> string[]
  "/" home, "/build" editor, "/match" lobby, "/for-agent" API reference.
  The game controls /waitroom, /duel and /side.

async navigate(path: string) -> string | null
  Switches to a listed path without reload. Returns the committed path.
  Requires canNavigate. Busy pages, live sessions and unsaved edits block it.
  Available on /for-agent even before loaded is true.

stop() -> void
  Cancels automation. A pending save may finish. Escape also returns control.

## window.neosAgent — local decks

Wait for status().canEdit on /, /build or /match.
Deck = {deckName: string, main: number[], extra: number[], side: number[]}.

async listDecks() -> string[] | null
  Lists local deck names. [] means no decks.

getDeck(name: string) -> Deck | null
  Reads a copy without selecting it.

searchCards(query: string | number) -> Card[]
  Up to 24 non-token matches by name or effect. Numbers and digit strings
  match exact codes. searchCards("15025844") finds Mystical Elf.
  Card = {code, name, effect, zone: "main" | "extra", attack?, defense?}.
  [] means no matches or unavailable data. Skip search for known codes.

async buildDeck({deckName, main, extra?, side?}) -> Deck | null
  Creates and selects a local deck. New nonblank name (max 80), numeric
  codes in the correct sections. Main 1–60, extra and side 0–15 (default []).

async selectDeck(name: string) -> Deck | null
  Selects an existing local deck by name.

## window.neosAgent — rooms

listBots() -> {deck, name, label}[]
  AI opponents. Use the deck field as bot.

async joinRoom({deckName, mode, bot?, first?}) -> string | null
  Opens a room and returns roomId. Requires canEdit and the selected nonempty deck.
  mode "practice" uses fixed AI without shuffling or deck checks.
  mode "ai" accepts an optional bot from listBots()[i].deck.
  mode "training" prepares automatically. Boolean first defaults to true.

async waitForAction(roomId: string) -> {action, requestId?} | null
  Next prompt after joining or submitting. One wait at a time. Use its string
  requestId once as id for the matching method. Steps may repeat or be skipped.
  Action "duel" hands off to window.neosDuelAgent.

ready(id) -> Receipt
  Uploads the deck and marks the player ready.
start(id) -> Receipt
  Starts the game when the host is prompted.
chooseHand(id, "rock" | "paper" | "scissors") -> Receipt
  Answers rock-paper-scissors.
chooseTurn(id, "first" | "second") -> Receipt
  Selects turn order.

Receipt = "submitted" (local send), "rejected" (invalid or failed)
or "unknown" (delivery uncertain). Only wait again after "submitted".

## window.neosDuelAgent — Main Phase

Supported training and controlled single-game AI decisions only.

observe() -> Decision | null
  Starts or reads direct play. Snapshot fields include numeric requestId and
  revision, perspective, turn, phase, actor, life, seconds, counts, visible
  cards, chains, events, prompt and actions. Card IDs distinguish copies.
  Actions are {id, description} pairs. Prompt "idle" offers commands such as
  summon, set, activate and change phase. "place" is a separate zero-based
  slot choice. "waiting" has no action.

async waitForDecision(previousRequestId?: number) -> Decision | null
  Without an ID, starts direct play and returns the current or next decision.
  After "submitted", pass the submitted requestId to await a fresh decision.

act({requestId, revision, actionId}, expiresAt?) -> "submitted" | "rejected"
  Synchronously submits one action. Use requestId, revision and a chosen
  actions[i].id as actionId from one snapshot. Optional Unix deadline in ms.
  "submitted" confirms local submission only.

stop() -> void
  Ends duel control. Phase changes, unsupported prompts, disconnects and
  timeouts also end control.

attach("observe" | "play") -> handle | null
  Optional exclusive alternative to direct calls. Retain the object in-page.
  Same observe, waitForDecision, act and stop methods plus a stopped promise
  resolving to the stop reason. Observe mode allows one read and no actions.

Null means unavailable, invalid or interrupted. On null, rejection, uncertainty
or manual takeover, stop without resending or reattaching. Leave the tab open.
