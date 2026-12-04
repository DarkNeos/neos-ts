# Projected duel field

The live duel and replay screens both render the play mat through `Mat`. The two Monster rows, two Spell & Trap rows and two shared Extra Monster Zones occupy 22 rectangular click targets. The reference board uses the same thin outline and translucent fill for all of them.

## Appearance and interaction

Give idle slots two clipped corners, a translucent dark plate and short illuminated rails. Use a cool cyan for the main rows and a violet accent for the shared zones. Leave the centre of each slot quiet so card art, position and stats remain legible. Apply the cut to the decoration alone so corner clicks, layout dimensions and card coordinates stay consistent at every board angle.

`Bg` already receives selectable, linked, disabled and hinted state from the duel stores. Keep those signals in their existing colours and give their outlines priority over the idle frame. Side piles and Field Zones keep their own styling.

The full-screen `Underlying` layer carries the grain and current-player tint. Add a stationary pattern of fine traces and move a soft band of light underneath its mask. The existing Neos animation switch stops the sweep and leaves the traces visible. This effect uses CSS and requires no per-frame React or store updates.

## Verification

Compare the empty board with the supplied screenshot. In a live AI duel, summon a monster from hand, inspect the selectable zones, click one and verify the card arrives there. Check live and replay views, Link and zone hints, the phase indicator and the animation switch. Retain screenshots of the idle board, the placement prompt and the occupied slot for human review.
