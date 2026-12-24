# Desktop duel viewport

Layout selects the duel viewport on /duel for both live play and replay.
The shared unit scale cap leaves unused space on large displays. Fit the
centered field to the projected hand height and the width remaining between
the fixed player, inspector and chain panels. Reserve space even when a
drawer closes so inspecting a card cannot move its hit target. Use the
existing root transform and inverse dimensions to keep the camera, field
and phase controls in one coordinate system. Keep touch layouts and other
routes capped. No session, protocol or replay state changes.

Check the limiting axis in unit tests. Resize a populated duel with both
panels open, compare hand bounds and edge targets, exercise the phase
picker and check a replay and touch orientations.

Use 1000 × 960 design units including the tilted stacks and full hand arc.
The inspector is the wider panel, with a 12px inset and 4px clearance.
Retain the existing minimum desktop scale for extremely small windows.
Hands beyond ten cards use the existing touch spacing limit on desktop
as well, preventing outer cards from spreading into the side panels.

## Scaling desktop controls

Life bars, drawers, notices, the toolbar and dialogs render through portals
outside the board transform. Fit these controls to a 1536 × 864 reference
viewport, keeping their original size on smaller screens. At 1920 × 1080
they grow to 125%, at 4K to 250%. Reserve the scaled inspector width before
fitting the board. A wide display cannot inflate controls beyond its height.

Use CSS zoom on portal surfaces so their text and hit areas grow together.
Viewport units and measured pointer deltas use screen CSS pixels, so divide
those distances by the UI scale inside zoomed surfaces. Leave the game root
and popup anchor coordinates in their existing coordinate systems. Remove
the scale on route exit. Check drawer clearance, life bars, chain and toolbar
sizes, phase selection, drag distances, resizing and touch fallback.

At desktop sizes from 1000 × 600, place field choices and counter payment
above the toolbar in the right gutter. While active, the chain list scrolls
in the upper part of that gutter. The choice bar scrolls separately below
it, leaving the hand accessible without moving the field.

## Browsing a pile during a desktop field choice

The zone list and the field choice both end just above the toolbar. Opening
the Extra Deck during material selection lets the drawer intercept clicks
on the prompt. Raising the choice would hide cards in the list instead.

Both surfaces use the toolbar's top edge and the same CSS zoom. Measure
the field choice with the existing panel observer. Its layout height
already uses unzoomed units, so reserve that height plus a gap above the
choice. The drawer body keeps its own scrolling and regains the space
when the choice closes. The board and toolbar stay in place. The counter
bar shares this layout. Touch layouts keep their own panel rules.

The duel dispatcher still sends card choices through the selection store.
During a choice, a click on the player's Extra Deck reopens its list
without consulting the idle action menu. Piles have no individual field
targets. Retain the current request check before handling the click and
keep all field candidates on the original click path. Replay skips player
choices. No packet, session, selection state or replay changes are needed.

In desktop Chrome, start training from the editor with a full Extra Deck.
Check the list and prompt bounds at native and scaled sizes. Cancel with
the list open, repeat the request, inspect the last entry, close and reopen
the list, select a monster and confirm. Verify progress, the two responses
and recovery of the list height.
