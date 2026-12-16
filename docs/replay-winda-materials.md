# Replaying El Shaddoll Winda with a required Fusion Material

The lobby reconstructs a YRP before publishing its timeline. In 12743.yrp
the first rejected response is 180, but the prompts diverge two inputs
earlier. Player 1 resolves Tearlaments Scheiren (572850) and selects Winda
(94977270, script alias 94977269) from the Extra Deck.

| Response | Bytes       | December 14 snapshot                | MyCard material selection             |
| -------- | ----------- | ----------------------------------- | ------------------------------------- |
| 177      | 01 00       | Winda                               | Winda                                 |
| 178      | 01 00       | Select 32467459 as partner          | Confirm Scheiren as required material |
| 179      | 01 04       | Incomplete place accepted as zone 0 | Select Shaddoll Beast (3717252)       |
| 180      | ff ff ff ff | Position rejected                   | Sort the two Main Deck cards          |
| 181      | 01 04 05    |                                     | Place in zone 5                       |
| 182      | 01 00 00 00 |                                     | Face-up attack                        |

Both koishipro-core.js 1.5.5 and 2.0.1 reject the original sequence with
the snapshot. The upstream Shaddoll procedure implicitly includes the fixed
material. [MyCard's fusion change](https://github.com/mycard/ygopro-scripts/commit/977058e560773f51799758f7cdea0b43a44a878d)
registers Winda through AddFusionProcFun2. Its mixed-material procedure uses
SetSelectedCard and SelectSubGroup. The first SelectUnselectCard presents
just the required material. The next presents its legal partners. Returning
two Main Deck monsters requires a sort that returning a Fusion Monster and
one Main Deck monster did not.

## Compatibility boundary

YRP2 does not identify the script branch. Run the supplied procedure first.
Only on a core retry following a matching Winda and material prompt sequence
try the MyCard registration once, checking the exact Winda script digest.
Reuse the supplied helpers, changing only Winda's registration for this
import. Rebuild from the same seed and responses with a fresh duel. Keep
prerelease downloads and released-code resolution scoped to the worker.
The comparison observer resets on the new opening batch as for missing
scripts. A second rejection still fails. Leave the archive, aliases, live
protocol, YRP3D playback and board comparisons unchanged.

## Verification

Test both card prints, other targets, nonmatching prompts, unknown scripts
and isolation between imports. Use the [lobby comparison](yrp-state-comparison.md)
with the unmodified snapshot. Check both material prompts, the sort, zone
and position above, and all paired boards through the 466 recorded inputs.
Record the real lobby import before and after the change.

The first prompt change is at checkpoint 56, record 90. The earlier Winda
summon has no fixed material. Both versions accept responses 17 and 18,
now as two SelectUnselectCard prompts. The second summon uses the fixed
material at record 700, the partner at 701 and SortCard at 711. Expect
1,150 paired checkpoints ending on record 1594 with responses exhausted.
