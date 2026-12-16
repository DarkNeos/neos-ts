# Preserve a known Main Deck card during top confirmation

In 17761.yrp the local engine returns card 40591390 from banishment to
player 0's Main Deck at slot 25. The query at record 520 supplies its
effective alias and explicit zero values for rank, link and link markers.
The next batch moves the same known face-down card to its own slot, then
confirms the top card. Treating this as a new set replaces the queried
properties with database defaults. The confirmation only supplies identity.
The worker sees unchanged query bytes and has no new deck update to send.

## Move handling

In the shared move handler, check the stored identity before assigning the
incoming code. A known card staying in the same Main Deck slot and position
has not been set again. Keep its field state through that move. Continue
processing sequence maintenance, visibility, chain cleanup, history and
animations in message order. A later query can still replace the values.

Keep the usual reset for hidden or changed identities, transfers, position
changes and materials. In particular, a zero-code sort still clears identity
until the local engine refreshes the deck. Apply the same rule to socket
packets and replay frames. No new records or changes to the wire format are
needed, so pausing immediately after the move or confirmation and seeking
to either record must agree.

## Verification

Decode the known move and confirmation alongside the hidden sort case.
Exercise the socket dispatcher with queried properties and inspect the
card after each message, including the return to its card back. Check the
reset boundary with other moves. Replay 17761.yrp at normal speed, compare
all 518 rendered checkpoints and check the full deck order. At records
521 and 522 and through record 612, slot 25 must retain the queried values.
At record 615 the insertion of 16605586 at the bottom must shift that card
to slot 26. Also verify the zero-code sort in 03417.yrp.
