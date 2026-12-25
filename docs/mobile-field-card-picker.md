# Direct selection and the duel card picker

The old selection strip could show only part of one card name. A candidate
in hand was treated as a list entry except during incremental selection.
This put the same visible card behind different controls across requests.

## Choosing the presentation

Protocol card, chain, tribute, sum and select/unselect messages enter
`selectCards`. Resolve each candidate and required card by controller, zone
and sequence against the live board. Hands, monster zones and spell/trap
zones have individual targets. A stack, material, missing slot or unknown
location cannot be clicked individually.

* When every target resolves, use the existing board highlights, count and
  actions. The player clicks the actual cards. Do not move the board or
  repeat the hand in a list. Keep the per-card effect menu for a card with
  more than one response.
* With both types of target, show all choices in one centered horizontal row
  on desktop and touch screens. Keep actual targets bound. Group effects of
  one card at the first occurrence with stable numbers. A direct click
  reveals the group when it fits. Clicking again can also reopen a collapsed
  list or bring a scrolled group back into view.
* When no target resolves, keep the dialog's preselection, confirmation,
  cancel, finish and double-click behavior. Use the horizontal card picker
  for live requests. Nested command pickers and explicit grouped dialogs
  keep their own presentation.

For repeated chain effects, group by controller, zone, sequence and material
index, including cards in a pile. Keep the original candidate number in
the accessible label. Each button still references its own response.
The browser Agent uses the keyboard action on a physical card. Its center
can be covered by the gallery or a neighboring hand card. The gallery
image of a physical card does not add another action.

The existing CardSelectionProcess owns selection, legality, cancellation,
response indices and cleanup. Neither changing presentation nor scrolling
submits a response. A material must never bind to the card holding it.
Keep the server's disclosed identity for inspection and the original
protocol indices for duplicate cards. Leave counter payments, automatic
responses and replay dispatch alone.

## Layout and input

Each card shows its artwork, location and selection or lock state. The name
remains in the accessible label and the reader. Only the row scrolls. Center
short rows. Leave part of the next card visible in long rows and show a
position indicator. Drag the indicator to scroll the row; it only changes
the scroll position and never selects a card. Support touch, trackpad and
mouse scrolling. On resize,
keep a single selection visible without overriding deliberate scrolling.

Moving the opponent's back row below the panel can push both hands
behind other controls. When a mixed request includes that row or the
opponent's hand, center the full board behind the picker. In portrait,
use a compact header and artwork so the two back rows can flank the
picker. Use the localized short spell/trap zone name on the tiles. Keep
collapse available even on short screens where the rows do not clear it.
Verify hand visibility, equal caption baselines and direct taps on both
back rows at 390 × 762, then fold on a smaller phone.

For other mixed targets on phones, leave the relevant rows below the
panel where possible. Avoid shrinking a monster row below 24 CSS pixels
or below its original height on a smaller screen. Allow collapsing the picker to expose
the unscaled board when targets are far apart. The desktop picker can also
be collapsed to expose the board. Keep the chain, inspector and actions
available. Restore the board when the request ends.

## Verification

Reproduce the Alpha and Herald tribute on a live server. Check direct taps,
replacement, count, the card sent to the graveyard and the subsequent summon.
Exercise hands alone, both field rows, mixed graveyard targets, materials,
mandatory cards, isolated piles and repeated effects. Verify actual wire
responses. Test mouse and touch input, rotation, the partial next card,
indicator bounds and short screens with long captions. Compare desktop and
mobile captures. Check the current build in simulator Safari.
