# Landscape touch duels

## Player interaction

A landscape touch player enters through the lobby and waiting room, taps a hand card and its action, chooses a zone or field target, then advances the phase. The board, both hands and the two life totals must fit while browser chrome is visible. Long effect, selection, sorting and result dialogs need a scrollable body and reachable actions. The same board renders imported replays.

## Layout and ownership

The duel route uses the compact layout when a coarse pointer is available, the viewport is landscape and its height is at most 600 CSS pixels. This uses the same short-window breakpoint as the chain panel. A normal-height Chrome window can also report a touchscreen. At those heights the zone hint belongs at the top center and the field selection prompt, count and confirmation belong together above the bottom toolbar. The viewport hook switches layouts on resize, including while a selection is open.

In the compact layout the duel route sizes the fixed body to the visible viewport. The browser retains its default viewport fitting on other routes. Safe-area insets and a small margin bound the duel surface, including body portals. The viewport hook tracks rotation, toolbar changes and the visual viewport. The board keeps its existing design coordinates and spring transforms. The scale leaves space on both sides for the two player panels, card detail and field prompts. Large touch hands use a bounded fan so the end cards stay within the board. Landscape sizing includes the height of that fan. Touch controls outside the board keep their CSS pixel sizes.

Landscape overlay type follows the usable side rail width and visible height. On a short phone screen, the chain number stays on the thumbnail and the card name uses the rest of the row. Ownership and resolution state wrap underneath. Wider compact windows have room for larger text. Buttons keep their touch targets as the labels resize. Check a two-link chain with the Safari toolbar visible, tap a link to inspect its card, and compare the same layout after hiding the toolbar.

Field selections, card actions and phase commands continue to use the existing stores, response callbacks and session identity. The layout must preserve an open prompt across rotation. Ant Design portals use the same available rectangle as the board. Dialog headers and footers stay reachable while the content scrolls. The compact field selection panel and card inspector occupy opposite sides of the board. Messages in the rail reset Ant Design’s inline centering transform so their full text stays inside the scroll container.

## Verification

At 1440 × 900, repeat a zone choice and a return-to-hand field choice with touch emulation both on and off. Verify the position of each prompt and submit one target. Repeat by tapping at 844 × 330, then resize across the height breakpoint with a selection open.

Check both landscape entry and portrait-to-landscape rotation, shorter and taller viewports, and asymmetric left/right insets. Check touch hit testing, hand and field selections, phase responses, modal scrolling and cancellation. Exercise the shared board with a replay. Record browser engine, visible dimensions and whether each run used physical hardware, browser emulation or a live game server. Device names alone do not establish hardware coverage.
