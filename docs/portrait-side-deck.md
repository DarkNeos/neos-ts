# Side decking on a portrait phone

Between games, a card used to claim the first touch movement as a drag.
This prevented the list from scrolling and made transfers depend on both
zones fitting in one viewport.

## Interaction and ownership

- On the Side route, use the deck editor's portrait breakpoint with a
  coarse pointer. Opt these cards out of React DnD at the source, leaving
  one-finger panning and tap synthesis to the browser. Keep the default
  drag behavior in the editor, on desktop and in landscape.
- A tap selects one copy by zone, index and card code. Highlight that copy,
  keep all three counts visible outside the scroller and show the portrait
  card reader with a named move action. Reserve space for the reader so
  the last row stays reachable. Reading, scrolling and closing do not edit
  the deck.
- Keep the move button compact beside the name. Its single-line label
  occupies 28 CSS pixels vertically. Extend its hit area into the header
  padding so a finger can still tap a 44-pixel target without reaching
  the close button.
- Offer the same destination as right click. Main and Extra cards go to
  Side. A Side card returns to Main or Extra according to
  `isExtraDeckCard`. Transfer one copy at a time so the player can choose
  the other card several screens away. Guard against a stale index, append
  at the destination and clear the selection on transfer or reset.
- The route owns the draft. `SideStore` continues to supply the persisted
  deck and stage. Only confirmation calls `sendUpdateDeck` and persists the
  result. The server still checks deck sizes. No changes to the wire format,
  game messages, turn choice or replay playback are required.

## Verification

Unit test duplicate and stale indices and unchanged ordering. In Chrome at
390 × 844 with touch, use the bundled Sky Striker Ace deck, scroll from
cards in both directions, inspect details, exchange distant cards, reset,
then trade Infinite Impermanence for Artifact Lancea. Compare the three
ordered lists, stored deck and single CTOS_UPDATE_DECK payload. Exercise
the same flow in iOS Simulator Safari. Retain the desktop drag, invalid
drop, right-click, editor and turn-choice checks.
