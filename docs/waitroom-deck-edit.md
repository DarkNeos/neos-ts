# Edit and switch the deck from the waiting room

## Problem

A player who has joined a room can choose another deck from the waiting-room
picker, but has no way to edit the selected deck there. The only editor route is
the lobby; leaving the room to use it costs the seat, the matchmaking slot and
the room code. The waiting room also shows no name, count or artwork for the
deck that will actually be submitted, so a forbidden or incomplete deck is only
discovered when the server rejects it.

## Player-visible behavior

- A seated player whose room is in the `WAITING` stage sees the same selected
  deck preview as the lobby: deck name, Main/Extra/Side counts and up to four
  card images. The whole strip still links to `/build` with the selected entry
  id, so it opens the same editor flow.
- The waiting room also offers the lobby's `DeckEdit` button. Both the button
  and the preview are the shared components from the lobby, not a room-specific
  deck list. The existing shared picker remains the only selector.
- Editing happens on the real `/build` route. The room connection, `roomStore`,
  the local seat and the WebSocket container are kept while the editor is open.
  A `returnTo: "/waitroom"` navigation state adds a `ReturnToRoom` button to the
  editor; it goes back through the history entry that opened the editor, so the
  player lands on their original seat without re-entering the room code.
- Saving and returning goes through the existing deck draft lifecycle (local and
  personal cloud entries, banlist checks, unsaved draft confirmation and save
  feedback). A saved rename or card change becomes the selected library entry,
  so the waiting-room preview and the next `UPDATE_DECK` describe the same deck.
- Changing the deck while `READY` withdraws readiness first. The existing
  picker callback used to send `HS_NOT_READY` by itself; that decision now
  lives in the same effect that decides whether an upload is required, so it
  also covers a saved deck that changed while the editor was open. The seat is
  ready again only after the player presses the ready button, and only the
  current deck can be started.
- When the room has already moved to rock-paper-scissors, turn choice or the
  duel, or when the seat was released or the connection closed, the effect does
  not send an old edit result. Returning to `/waitroom` renders the current
  stage UI (the duel route, the choice prompt, the disconnected page, or a room
  without a seat). The deck preview stays visible without the link/edit affordance
  outside the waiting stage, so the room layout does not jump when the choice
  prompt replaces the waiting controls; the editing controls are only rendered
  for a present, seated player in the waiting stage.

## State and ownership

`deckLibraryStore` remains the single source of truth for the selection and
`deckStore`/`personalCloudDeckStore` for its contents. `deckDraftStore` is
unchanged: the editor still protects a draft when another entry is requested.

The waiting room keeps a per-connection record of the last deck that was
successfully sent with `UPDATE_DECK`. It is a `WeakMap` keyed by the UI
container (the connection identity), so a reconnected session starts fresh.
The record is `seat + deck name + all three zones`, which is enough to notice a
rename (the server only receives cards, but the local preview includes the
name) and to avoid a redundant upload when a route round-trip did not change
the deck. `waitingDeckAction` in `deckSync.ts` is a pure decision table:

| uploaded key | player state | action |
| --- | --- | --- |
| equal to current | any | none |
| different or missing | `NO_READY` | upload the current deck, then `HS_NOT_READY` |
| different | `READY` | `HS_NOT_READY`, then upload after the server reports `NO_READY` |
| missing | `READY` | none (keep the old behavior for an unknown upload) |
| other states | | none |

The upload path is guarded by the same conditions as before (`stage` is
`WAITING`, a local seat exists, the seat has a player, not training, not
`deferDeckUpload`). A seat that has been released has no `me` player, so the
effect and the new controls stop. Because the key is stored outside React,
returning from the editor with a different deck still withdraws readiness
instead of relying on a remounted `useRef`.

## Compatibility

No protocol, wire format, persistence or replay code changes. The only new
translation string is the editor's return-to-room label (all four languages).
Lobby links keep their `editDeckId` state; the lobby edit button now passes the
same state so both entry points select the same deck from the editor's list.
The share of card images and the existing image preloader are unchanged.

## Verification

- Unit: the decision table above, key stability and rename/zone-change cases.
- Chrome e2e with the captured transport: the seated waiting room shows the
  shared preview; switching the picker updates preview and upload; editing,
  renaming and adding a card via the real editor, saving, returning to the same
  seat, and the next `UPDATE_DECK`; ready withdrawal and re-ready; a rejected
  deck keeps the existing server error message and blocks play; stage changes,
  released seat and disconnect do not submit; narrow-viewport usability.
- Reviewer: full diff, design and report, Lexmount browser evidence for the
  preview and the affected flows.
