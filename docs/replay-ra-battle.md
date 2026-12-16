# Battle commands after a Trap Monster leaves the field

The lobby builds the entire YRP in a worker before it can show a board.
In 02018.yrp the December 14 snapshot rejects response 425. All
1,113 paired boards agree because the comparison observes the same duel
that creates the timeline. It cannot detect an extra prompt in that duel.

## First divergence

The YRP2 start time is 2026-11-02 01:45:58 UTC. At record 1521 a battle
sends 101307073 (79654215) from Monster Zone 4 to the Graveyard. It is
now a Trap. The [October 30 revision](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/c7370862c8c39f065c816414c1dc0e174d9428da)
of 101307052 checks the current monster type for its trigger and damage
calculation. The [November 28 change](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/cb0a3a9313858b2636f1b8a6910a4ab00d8ec4d0)
uses the previous on-field type for the trigger. The released script
85804398 therefore starts a chain at record 1524, checkpoint 1103.

| Input   | Bytes                             | December 14 snapshot                       | Historical type check               |
| ------- | --------------------------------- | ------------------------------------------ | ----------------------------------- |
| 423     | ff ff ff ff                       | Decline 27548199 in response to the effect | Pass at damage step end             |
| 424     | ff ff ff ff                       | Pass, then 6000 → 3000 → 4000 LP           | Pass, LP stays at 6000              |
| 425     | 01 00 01 00                       | Empty SelectChain at record 1533           | SelectBattleCmd, attacker index 1   |
| 426–429 | Two cancellations and two attacks | Import stopped                             | Cancel and declare the attack twice |
| 430     | 01 01                             |                                            | Select target index 1               |

## Compatibility boundary

The recording contains no script manifest. Try the supplied scripts first.
On a core rejection, check the YRP2 time window above, the prerelease
chain source and its released damage description, and an attack command
rejected at the empty chain window following recovery. Only adapt the
known SHA-256 revision of the released script. Restore the two monster
type checks together so a mixed destruction group excludes Traps from
the damage sum as well. Keep the released set codes and alias handling.

Reuse the existing single restart with a fresh duel, the original seed and
all recorded inputs. The observer resets on the new opening batch. A second
rejection remains an error. No archive, global script cache, live handler,
YRP3D playback or comparison rule changes.

## Verification

Test the time limits, command, prompt, chain identity, digest and isolation.
Compare the raw prompt sequence with the historical script using the
released set codes. Record both lobby imports with the unchanged resource
snapshot and run the [full comparison](yrp-state-comparison.md). Check the
first changed batch, the attack from Monster Zone 6 to Monster Zone 3,
and the final prompt after 563 inputs.
