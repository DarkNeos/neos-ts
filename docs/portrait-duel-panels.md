# Card inspection in portrait duels

Tapping the extra deck opens the zone list. Choosing an entry opens its card details while the list stays open. The side drawers cover the extra deck and other targets on a phone held upright. Training, connected duels and replay inspection all mount these drawers on the duel route.

## Layout

On a portrait touch viewport up to 600 CSS pixels wide, place the detail drawer above the opponent's hand and the zone list below the player's hand. Size the two drawer portals within the free space around the centered, scaled board. Leave the toolbar reachable and keep the middle of the screen available for taps. Put the effect first in the scrollable detail body, followed by compact art and stats. Arrange zone entries horizontally so players can browse a full extra deck. Both close controls stay visible while their content scrolls.

Keep the drawer components mounted across rotation and keep the existing card and list stores responsible for selection, inspection restrictions and closing. The landscape and desktop sidebars continue to use their existing layout.

## Verification

Start training from a deck editor with multiple extra deck cards. Inspect a later entry, read its effect, tap the extra deck with either or both panels open and close each independently. Rotate while inspecting a card. Compare the landscape and desktop drawer and field bounds and screenshots against the same scene on the base commit. Exercise the shared duel surface in a replay and check the viewport unit tests.
