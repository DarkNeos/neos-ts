# Hand shuffle presentation

Choosing Shuffle Hand in the phase picker sends idle response 8. The server
returns the codes in slot order. The old handler replaced the faces and moved
each slot to its existing fan position, so a visible shuffle could finish in a
single paint.

## Sequence

Keep the phase command, decoder and per-connection queue unchanged. For a
multi-card hand, use the existing card shuffle task and each card's spring.
Gather the fan toward the middle, turn known cards over, separate alternating
cards into two packets and cross them. Spread to the same fan targets as a
normal hand move, using the current count and sequence after transfers
between players. Use the animation setting and replay rate for each leg.
Keep the hand within its own end of the board for either perspective.

A draw can move from deck depth 7 to hand slot 2 at the same depth. Use
the known code to set the resting face independently of spring updates.
Release that override during reveal, focus and shuffle animations so the
card turns from its visible starting face without a one-frame jump.

The handler owns the slot update. Change a slot's identity while its back is
visible and keep its UUID, sequence and controller. A zero code stays hidden.
Never infer a permutation from matching card names or invent a new order.
Clear chain bindings and reset temporary state as before. Wait for every card
to return before processing the next prompt. Empty hands, single cards and
extra deck shuffles keep the ordinary update path.

A seek can rebuild a board with no mounted cards. Skipped presentation must
still apply the server result. A server close drains the received packets,
so an in-flight shuffle finishes before the next queued message. Leaving
the duel, replacing the session or seeking cancels the animation and prevents
a late callback from writing to the new board.

## Verification

At default speed, click Shuffle Hand in a live AI duel. Compare the hand
before and after, record movement and summon a card from its final slot.
Use deterministic browser messages to check the exact order, hidden and
duplicate cards, the timing of the face change, prompt ordering and skip or
reset behavior. Close a socket during the cut after a transfer and check
that the remaining cards are hidden and evenly spaced. Repeat with animation
disabled. Draw five cards from a ten-card deck and one more, checking
the third face before and after cutting with animation on and off.
Check the motion in isolation and replay the managed fixtures
without changing checkpoint expectations.
