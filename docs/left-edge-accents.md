# Remove decorative edge stripes from panels and controls

A yellow edge on the deck shelf competes with the name and the selection
feedback. The same treatment appears on other sides, including the top of
the player's seat and the rings of the phase control. Check borders, outlines,
inset shadows, pseudo-elements and the custom properties feeding them.

A stripe is distracting in any color. In particular, the duel card menu
adds a two-pixel cyan inset shadow when the pointer reaches Activate.
Card builds action items for both idle and battle commands. The shared
dropdown gives the active row the same treatment as a highlighted select
option. Let the row fill show hover or arrow navigation. In forced colors,
underline active text as the system can override the fill. Keep the check on
the selected option and the focus ring on the keyboard control.

## Shared UI

The lobby and waiting room share DeckLibraryPicker and DeckShelf. Keep their
thin glass rims, give both waiting room headings the same inset and let the
seat label identify the local player. Drop decorative rules on panels and
drawers. Use fills and icons for pressed items and notices. Avoid single-edge
stripes on any side. Keep thin dividers between sections and full keyboard
focus rings. Use a soft shadow for depth on the phase control. Check both
outer and inset shadows on hovered rows, including online deck results.
Remove the home panel highlight and let the dialog glint cross the full
title background.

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
attribute icons, attack and summon effects. In forced colors use the
system highlight and its text color for changed field signs.

These changes belong to the stylesheets. The library store owns deck
selection, the room handler confirms entry, and duel state still drives
the existing classes and attributes. No packet or replay changes are needed.

## Validation

Check both seats and headings, the shelf at rest and on hover, and the
keyboard picker. Exercise phase and chain controls, field and modal
selections, sorting, inspection and replay. Hover Activate from idle and
battle commands and choose an effect. Verify one response per choice.
Check the highlighted and selected picker rows independently. Inspect a
notice, the room tabs and the appearance chooser. Compare computed styles in
Chrome, including pseudo-elements. Inspect representative phone layouts
and verify the standalone build before handoff.
