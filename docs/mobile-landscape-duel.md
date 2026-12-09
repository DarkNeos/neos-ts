# Duel prompts on desktop and short landscape windows

## Player interaction

A landscape touch player enters through the lobby and waiting room, taps a hand card and its action, chooses a zone or field target, then advances the phase. The board, both hands and the two life totals must fit while browser chrome is visible. Long effect, selection, sorting and result dialogs need a scrollable body and reachable actions. The same board renders imported replays.

## Layout and ownership

The place instruction appears at the top center. Field selection text, progress and buttons sit above the toolbar at the bottom center. When that bar opens or wraps, the board fits above its measured top edge so the player's hand stays visible. The same layout applies to a mouse and a touchscreen.

The right rail is for short landscape windows. First measure the desktop toolbar and selection bar (one row when it is closed). Keep the centered layout if the remaining height fits the board with hands about 44 CSS pixels wide. Otherwise use a rail only if at least 108 CSS pixels are available on each side of the fitted board after safe-area insets. Narrow windows keep the centered controls. In rail mode the duel surface follows the visible viewport. Large hands use a bounded fan so the end cards stay on the board across resizes.

The server can supply a place instruction before requesting a zone. Display it for the actual choice, through partial picks and resizes, until submission, cancellation or replacement. An automatic choice needs no prompt. Ordinary messages still expire independently.

In the right rail, text size follows its usable width and the visible height. On a short phone screen, the chain number stays on the thumbnail and the card name uses the rest of the row. Ownership and resolution state wrap underneath. Buttons keep their touch targets as the labels resize. Check a two-link chain with the Safari toolbar visible, tap a link to inspect its card, and compare the same layout after hiding the toolbar.

Field selections, card actions and phase commands continue to use the existing stores, response callbacks and session identity. The layout must preserve an open prompt across rotation. Ant Design portals use the same available rectangle as the board. Dialog headers and footers stay reachable while the content scrolls. The compact field selection panel and card inspector occupy opposite sides of the board.

## Verification

Check both landscape entry and portrait-to-landscape rotation, shorter and taller viewports, and asymmetric left/right insets. Check touch hit testing, hand and field selections, phase responses, modal scrolling and cancellation. Exercise the shared board with a replay. Record browser engine, visible dimensions and whether each run used physical hardware, browser emulation or a live game server. Device names alone do not establish hardware coverage.
