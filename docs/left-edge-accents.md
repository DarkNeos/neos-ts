# Remove yellow borders from panels and controls

A yellow edge on the deck shelf competes with the name and the selection
feedback. The same treatment appears on other sides, including the top of
the player's seat and the rings of the phase control. Check borders, outlines,
inset shadows, pseudo-elements and the custom properties feeding them.

## Shared UI

The lobby and waiting room share DeckLibraryPicker and DeckShelf. Keep their
thin glass rims, give both waiting room headings the same inset and let the
seat label identify the local player. Drop decorative rules on panels and
drawers. Use the existing cool focus color where an edge conveys interaction.
Keep checks, active icons, text and filled buttons. A selected item must
remain recognizable when another item has keyboard focus. In the editor
tour, keep the drop target blue as described in the instructions. Highlight
the source in violet.

## Duel

Live play and replay render the same PlayMat. Highlight the turn player's
name independently of the timer. Keep phase ownership, available actions,
chain states and the end phase distinguishable. Use mint for playable cards
and places, blue for selected field cards and violet for hinted zones.
Give destination slots in action history their own violet color so that
the slot borders do not inherit the gold text color.
Retain checkmarks and order numbers on choices. Use cyan for the active clock as
its progress bar touches the player panel on phones. Preserve card artwork,
attribute icons, attack and summon effects.

These changes belong to the stylesheets. The library store owns deck
selection, the room handler confirms entry, and duel state still drives
the existing classes and attributes. No packet or replay changes are needed.

## Validation

Check both seats and headings, the shelf at rest and on hover, and the
keyboard picker. Exercise phase and chain controls, field and modal
selections, sorting, inspection and replay. Compare computed styles in
Chrome, including pseudo-elements. Inspect representative phone layouts
and verify the standalone build before handoff.
