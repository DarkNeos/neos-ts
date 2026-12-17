# Main Deck shuffle

The old 140 ms lateral shake ended before the packets could be distinguished.
For a normal shuffle, the live and replay dispatcher already clears identities
and moves cards into place. Wait for the whole affected deck before starting
a coordinated cut. Only this operation passes a deck size to the card spring.
Leave top-card reveals, reversal, Extra Deck and hand behavior intact.

Group sequence numbers modulo three so the visual packets interleave
in the existing depth order. Mirror the motion around the board center.
Keep the resting height, vertical position and rotation for every card.
Keep backs toward the viewer. Never write visual ordering into game state.
Reuse speed scaling, seeking, abort and final pose restoration. Skip a lone card.

Check mirrored geometry and odd counts in Node, then search with Reinforcement
of the Army in a live AI room at default speed. Verify backs, stationary
opposing deck, remaining count and subsequent summon. Run replay regression
without changing checkpoint expectations.

## Straight cuts

Drive only horizontal translation with a single 800 ms progress value.
The outer packets slide past one another at full speed while the third
slides inward and back along the same line. Its shorter stroke peaks at
the crossing so the packets do not all overlap there. With two cards,
only the outer packets move. Ease into and out of the cut and stagger
the final approach from bottom to top. Check both sides, opposite travel,
three distinct positions, compact bounds and the unchanged vertical
position and rotation over the entire replay animation.
