# Equipment at local YRP batch boundaries

In 30719.yrp the move to graveyard slot 5 and the removal of the equip
target occur in different engine batches. Record 374 still points to
monster slot 0. At record 376 the engine has dropped the link without
sending MSG_UNEQUIP. The old target survives in Neos until that monster moves.

## Snapshot and packet semantics

The lobby worker queries every zone without caching after each process
batch. The query requests QUERY_EQUIP_CARD, but the engine omits that bit
when there is no target. In the worker's full refresh, encode that result
as an explicit empty equip address. Preserve real targets and the existing
empty-slot encoding. Serialize before comparing with the previous zone
snapshot so a change in just this relationship produces one refresh.

The adapter maps a zero location to an absent endpoint and preserves the
field mask. The shared update handler can then clear just the outgoing
equip UUID. A partial network or recorded YRP3D update that omits the bit
still leaves the relationship untouched. Movement, chain animations, other
targets, and packet order keep their existing behavior. Seeking decodes
the same refresh again.

## Other boundaries in the same recording

The full comparison also exercises a resolving source moving to the Extra
Deck (record 520) and becoming a material under an Extra Deck host (1120).
Both moves clear the visible binding. Use the worker's existing batch-end
chain source lookup for deck destinations including materials. Bind by
controller, zone, slot and material index while keeping the activation
address. Live connections and network recordings have no local field query.

A later activation negation skips a solved message before the next link
starts (1264). Verify this transition against the shared chain handling
when integrating the recording. The raw core queries and comparison rules
remain the reference.

## Verification

Exercise query flags and empty addresses with codec tests. Check a partial
update through the socket dispatcher and a full refresh through a synthetic
lobby import. In Chrome, compare all 922 boundaries of 30719.yrp using the
same resource set as the original report. Inspect records 374, 376, 377,
378, 520, 1120 and 1264 and require an equal result with no unpaired boards.
