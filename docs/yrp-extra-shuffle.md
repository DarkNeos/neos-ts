# Extra Deck queries after a local YRP shuffle

In 20246.yrp player 0 banishes three cards. Only 59400890 remains in
Extra Deck slot 0. At batch 1465 the engine sends MSG_SHUFFLE_EXTRA and
the card stays in that slot. The shared shuffle handler resets field state
on face-down cards, including their queried properties. The local replay
engine normally omits a zone update when its bytes match the prior query.
This leaves the database alias and three missing fields until the card
moves again at batch 1618.

## Restoring the query

Map each shuffle opcode to its engine location. Invalidate the snapshot
for the specified player and location and use the existing chain source
observation for these shuffles. The shuffle handler clears bindings even
when codes repeat. Only the engine can identify the new source slot.

Keep the messages in order. At the end of the process batch, the usual
refresh writes one MSG_UPDATE_DATA for the shuffled zone. This restores
the queried values in playback and on seek, even for a one-card shuffle
or multiple identical copies. Other zones retain normal deduplication.
Live duels and imported YRP3D files keep their original packet streams and
hidden-card rules.

## Verification

Exercise an unchanged one-card Extra Deck in the generated lobby puzzle.
Compare the alias, rank, link rating and link markers before the shuffle,
at the batch boundary and at the following checkpoint.

Compare all 1,702 checkpoints of 20246.yrp by batch and response. The
shuffle is still record 2169. The added update ends that batch at 2170.
Across checkpoints 1455 through 1606 the alias must remain 59400890 and
rank, link and link markers must each be present and zero. Check the
subsequent move to banished slot 49 and confirm that the face-down card
looks the same in both recordings.
