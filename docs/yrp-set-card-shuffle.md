# Set card previews after a local YRP shuffle

In 08598.yrp, record 1312 shuffles two set Traps in controller 1's
Spell & Trap Zone. The packet lists their old positions. Both destination
addresses are empty because neither card has materials. The shared shuffle
handler clears hidden identities, field data and chain bindings. The engine
still knows both cards, but the worker drops its next zone update when the
query bytes match the preceding snapshot. A different permutation can
already trigger an update, but stepping stops on the shuffle before that
update runs.

## Batch and playback boundaries

Invalidate the snapshots for the shuffled controllers and zones using the
old locations. The core writes all sources before all destinations. Both the
worker and the network adapter interleave these addresses for the codec
without modifying the original replay packet. Query the field after all
core messages in the batch. This covers repeated copies, unchanged
order, new permutations and monsters
with materials. Use the full query for each slot. Never infer card identities
from the old order or turn a set card face up.

When a shuffle closes a batch, keep its refresh packets with that replay
frame. Each attached packet still counts toward the 200,000-message
and 128 MiB limits. Apply them in query order after the shared shuffle handler and before
acknowledging the frame. This keeps the shuffle and its previews together
for normal play, single steps and seeks. A batch with more events after
the shuffle keeps its usual end-of-batch updates to avoid showing future
state. Only the local worker supplies the extra data. Live duels and
imported YRP3D streams still clear unknown cards and follow their own
packets.

## Verification

Compare all 1,142 boards from the lobby import. At checkpoint 955, batch
963, slots 1 and 2 should show 91444835 and 37839434 with their queried
aliases and types. Both positions remain face down (10), with no reveal
flag. Check the step from 1311 and the return from the next action in Chrome.
Exercise a generated shuffle with unchanged and changed order, fresh
decoding on seek, and the existing YRP3D material shuffle without local
queries.
