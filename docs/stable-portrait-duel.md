# Stable field geometry on portrait phones

A player can be aiming at a zone when a question arrives. The portrait viewport
hook used the measured prompt, player and control edges as inputs to the field
scale and center. Opening the inspector during field selection could change
those inputs again. The resize observers and React portals update on different
frames, so checking only the final position misses some movement.

## Layout contract

Fit the 960-unit hand envelope once per viewport size, leaving space above for
life and a docked question and below for the toolbar and field controls. Keep
the width limit and allow a smaller field on short screens. Neither the text
nor the presence of a prompt, chain, notice or inspector determines the
transform. Use the resulting hand boundaries to constrain the panels. Keep
long names, instructions, effects and choices scrollable within those bounds.
When space is scarce, share the lower row and keep the existing temporary
reader behavior for explicit inspection. Preserve safe insets.

The viewport hook owns scale and translation. The portals own their content
and scrolling. The card selection process and DuelChoice still validate and
submit responses. No changes to the dispatcher, timing, replay input handling,
camera, landscape rails or desktop controls are needed.

## Verification

Compare the same Chrome touch scenarios before and after the change. Sample
the field edges, one spell/trap zone center, phase control, life and toolbar on
each animation frame from inspection through selection, confirmation and
dismissal. Switch between short and long cards, scroll to the end of the text,
answer a question and tap the original zone. Check the response bytes. Repeat
on a short phone. Exercise chain links, simultaneous notices, training, replay,
landscape rotation, desktop and Safari in the iOS simulator. Unit tests cover
the hand envelope and width limit. Replace the old synthetic rail test that
required the field to move with a fixed-position check.

## Compact controls

Use 960 design units across on a portrait phone. Keep the deck counts closer
to the field so that the wider board still shows both stacks and counts.
The life row uses smaller labels and less padding. Player hints scroll
horizontally beside the name to keep the same height as they appear or
disappear. A short portrait picker puts cancel and submit side by side so
neither action requires scrolling. Questions and card effects
use 13px text, and the lower controls start at 12px with 36px tap targets. Short
screens place the selection count beside the candidates so the check mark
below the selected card remains visible. The [live toolbar](portrait-duel-toolbar.md)
shares a row with the chain and scales with the viewport. Larger menus share
that row when less than 156px remains below the hand envelope, excluding the
safe inset. Spare height goes to the reader above the field. Off-field candidates scroll
horizontally so a check mark cannot push the submit button onto another row.
A notice during field selection uses the opposite edge of the field so the
player can still confirm without moving their finger.

A full-width inspector uses the left column for the effect and the right
column for the illustration and stats. Each column scrolls independently.
Below 240px of actual panel width, for example beside a pile, use the
single scrollable column to avoid squeezing the effect into a few characters.
