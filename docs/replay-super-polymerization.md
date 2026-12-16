# Super Polymerization and Ra in local YRP reconstruction

The lobby builds the entire replay in a worker before it opens the board.
In 18905.yrp the core rejects response 102. That rejection occurs after
two accepted inputs have already gone to the wrong actions.

## Reconstructing the prompts

The December 14 snapshot uses c48130397.lua for both prints of Super
Polymerization, including 48130398. Its activation check includes all of
the player's on-field Fusion Materials. Its resolution filter excludes
cards immune to the spell. [MyCard's spell](https://code.moenext.com/mycard/ygopro-scripts-888/-/blob/4e6a0809f324835bdd8ad9665d4b0bd35d0e1bee/c48130397.lua)
uses the [shared material check](https://code.moenext.com/mycard/ygopro-scripts-888/-/blob/4e6a0809f324835bdd8ad9665d4b0bd35d0e1bee/procedure.lua#L2942)
at activation too. This check was present by November 6, before the
November 13 recording (UTC). The replay has no script manifest. Running
the December 16 MyCard competitive scripts and separately changing just
the player's filter in the December 14 snapshot
both reproduce the following prompt sequence with the original responses.

Ra (101307030, released as 10000100) is immune to other cards' effects.
Including it makes 69946549 available at response 90 and 64740385 at
response 100. The first extra Super Polymerization choice appears at
checkpoint 230, record 317. The player passes. The extra choice at
record 356 changes the meaning of index 1.

| Response | Original bytes | December 14 snapshot                    | With immune materials excluded   |
| -------- | -------------- | --------------------------------------- | -------------------------------- |
| 100      | 01 00 00 00    | Maxx “C” after Super Polymerization     | Ra after Maxx “C”                |
| 101      | 01 00          | Second chain link, Power of the Duelist | Discard 101307004                |
| 102      | 01 04 02       | Rejected as an option index             | Choose player 1's Monster Zone 2 |
| 103      | 00 00 00 00    | Unreached                               | Chain Effect Veiler              |
| 104      | 01 02          | Unreached                               | Target Ra                        |

The short discard response is accepted as index 1 in the zero-filled
chain response buffer. The next three bytes cannot select any of the
three effect descriptions 1145589521 through 1145589523. Mapping
101307067 to 71599345 is correct and needs no change.

## Compatibility and verification

Try the supplied scripts first. On a YRP2 retry, look for the shifted Ra
choice, the opponent's chain and option prompts and the single discard
and opposing zone answers. For the known script digest, reuse the spell's
own resolution filter for the player's materials at activation. Leave
opposing materials and resolution alone. Share the [single restart](replay-winda-materials.md)
from the original seed and let the core validate every input. Discard
the failed attempt's checkpoints. Keep the archive, live duels, YRP3D,
comparison rules and other imports unchanged. Unrecognized revisions
and a second rejection retain the import error.

Test both spell prints, Ra's prerelease and released codes, prompt order,
player and zone boundaries, unknown scripts and isolation between imports.
Run the [Chrome lobby comparison](yrp-state-comparison.md) with the
unaltered snapshot. Check the first changed prompt and the sequence
above, all 116 inputs and the final battle prompt. Record both lobby
imports and verify playback through the original failure.
