# Main Deck queries after a local YRP sort

In 03417.yrp the player accepts the order of three cards at the top of the
Main Deck. The engine emits one zero-code MSG_MOVE per card, each back to
its own slot. The shared move handler clears the identity and resets
face-down card data. The local YRP worker normally omits a zone update when
the query bytes match its previous snapshot. At batch 501 this leaves the
rendered deck without the codes or properties that the engine still knows.

## Refresh boundary

Invalidate the destination player's Main Deck snapshot on a zero-code move
into that zone. The existing end-of-batch query then emits one MSG_UPDATE_DATA
for the deck, even when all three moves leave the order unchanged. This also
covers repeated copies. Other zones and moves onto materials keep their
usual comparison. A real order change already triggers a refresh.

Keep the original messages in order. Only the local engine can supply the
complete query. The shared handler continues to honor hidden codes during
individual moves and in live duels and YRP3D recordings. The batch refresh
restores queried values through the usual decoder and update handler during
playback and seeking. Card backs still follow position and reveal flags.

## Verification

Exercise a three-card sort with an unchanged order in the generated lobby
comparison. Check the prompt, the zero-code moves, the outward-facing card
and the following transfer to the bottom. Include a print with a distinct
alias and check zero-valued properties.

Compare all 675 boundaries of 03417.yrp. At checkpoint 492 (batch 501,
response 205) slots 18 through 20 must retain 40318957, 1186447 and 23434538.
At batch 502 those codes must occupy slots 0 through 2 in the same order.
The extra update shifts the batch endpoints from records 696 and 700 to
697 and 701. Verify both endpoints in ordinary playback and by seeking.
