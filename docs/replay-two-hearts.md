# Recovering the deck search in 17518.yrp

The lobby builds the complete YRP timeline in a worker before opening the
duel. On the December 14 snapshot, response 55 selects index 5 from only
five cards at record 281. This is the first rejection. Earlier legal indices
can already have selected different cards.

## First divergence

Tearlaments Scheiren (572850) supplies itself as a required material for
the Fusion Summon of 32467459. The snapshot checks membership in the
finished group. [MyCard's mixed procedure](https://github.com/mycard/ygopro-scripts/commit/0858683b27c0aa68c278344e59c436e3d4cba813)
marks the required material before SelectSubGroup. Both paths ask three
questions and accept the same inputs, with different meanings.

| Response | Bytes | Snapshot selection         | Required material first      |
| -------- | ----- | -------------------------- | ---------------------------- |
| 13       | 01 02 | 32467459                   | 32467459                     |
| 14       | 01 00 | 77723643                   | 572850                       |
| 15       | 01 02 | 23434539                   | 70405001                     |
| 16       | 01 00 | 572850                     | 77723643                     |
| 40       | 01 01 | 50073633 of six candidates | 50073633 of seven candidates |
| 55       | 01 05 | Out of range               | 44001993                     |

The three cards sorted at response 17 now include 70405001. The later
search offers 97462632, 24088928, 98684220, 98684220, 70405001 and
44001993 in that order. The next input selects 30328508 to discard.
Both searches use their original scripts.

## Retry boundary

On a core retry, inspect the submitted prompts only. An index one past
a mandatory single-card deck search must follow the same player's
32467459 selection, three material picks (a free choice first, a forced
choice last) and a sort of three cards in that player's deck. The first recorded pick must also be valid as
confirmation of a single fixed card. Check the exact card script digest
and set the required card before its existing subgroup selection. This
preserves the card's own filters and leaves summons without a required
material alone. This one-line change produced the same prompt bytes as
the mixed procedure throughout this replay.

Reuse the existing one-retry limit and fresh duel for Shaddoll scripts.
The comparison observer discards the failed pass on the next opening
batch. Keep Winda's short prompt pattern separate. A further rejection
still fails import.

Successful imports, unknown card revisions, live duels, YRP3D playback
and board comparison rules keep their original behavior. The recording
has no resource manifest, so the historical procedure is inferred from
the matching choices and the original response stream.

## Verification

Record the lobby import on both revisions with the December 14 snapshot
and default view and speed. Test the retry boundary with matching and
unrelated prompts, including Winda's distinct case. Run the
[board comparison](yrp-state-comparison.md) with the original file.
Check the first prompt change at checkpoint 46 (record 93), the six
candidates at checkpoint 173 (record 281) and the discard at record 287.
Expect 797 paired checkpoints through record 1134, with all 273 inputs
consumed. Recheck 12743.yrp for Winda.
