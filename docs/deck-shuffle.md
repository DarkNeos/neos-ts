# Main Deck shuffle

The old 140 ms lateral shake ended before the two packets could be distinguished.
For a normal shuffle, the live and replay dispatcher already clears identities
and moves cards into place. Wait for the whole affected deck before starting
a coordinated cut. Only this operation passes a deck size to the card spring.
Leave top-card reveals, reversal, Extra Deck and hand behavior intact.

Use alternating sequence numbers as two visual packets so that they interleave
in the existing depth order. Mirror the path around the board center, moving
inward to leave room at the edge. Separate the packets, cross at different
vertical offsets, then bring their edges together and settle in sequence.
Keep backs toward the viewer. Never write visual ordering into game state.
Reuse speed scaling, seeking, abort and final pose restoration. Skip a lone card.

Check mirrored geometry and odd counts in Node, then search with Reinforcement
of the Army in a live AI room at default speed. Verify backs, stationary
opposing deck, remaining count and subsequent summon. Run replay regression
without changing checkpoint expectations.

## Continuous motion

Borrow the hand shuffle's two-packet silhouette. Four separate eased moves
made both packets stop at the crossing. Instead, animate one normalized
progress value over 800 ms. Derive translation and angle together from a
smooth arc with zero endpoint velocity and maximum lateral speed at center.
Vary progress only on the final approach so the stack closes from bottom
to top. This leaves the resting transform untouched. Check motion on both
sides of the midpoint and compare frame samples from the same replay.
