# Main Deck shuffle

The old 140 ms lateral shake ended before the packets could be distinguished.
For a normal shuffle, the live and replay dispatcher already clears identities
and moves cards into place. Wait for the whole affected deck before starting
a coordinated cut. Only this operation passes a deck size to the card spring.
Leave top-card reveals, reversal, Extra Deck and hand behavior intact.

Group sequence numbers modulo three so the visual packets interleave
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

Animate one normalized
progress value over 800 ms. Derive translation and angle together from a
compact ellipse with zero endpoint velocity. Space three packets 120 degrees
apart so each passes the others without all three covering one another.
Two remaining cards use two of those paths. Limit translation to 43% of
card height horizontally and 33% vertically, including the inward bias.
Vary progress only on the final approach so the stack closes from bottom
to top. This leaves the resting transform untouched. Check motion on both
sides of the midpoint and compare frame samples from the same replay.
