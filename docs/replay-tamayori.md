# The missing Fusion choice in 01083.yrp

The lobby reconstructs a YRP before opening the duel. The December 14
snapshot rejects input 410 even though all 1,061 rendered boards so far
match the engine. Both views follow the same reconstruction. To check
the original choices separately, replay the same seed and responses
with the [October 31 prerelease cards and IMPH database](https://code.moenext.com/mycard/pre-release-database-cdb/-/tree/8c0b471f960419ccd09f9aea9196f616462b2c32)
and [contemporary MyCard scripts](https://github.com/mycard/ygopro-scripts/tree/0be9a8ac948f6ac38f4ed3ba45d439290d04415a).
Keep the supplied core and release database. The recording has no script
manifest, so this is a reconstruction of the recording environment.

Tamayori (101307018) resolves after response 317. Its
[prerelease script](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/dc69d17c79d71aa2c7b0e7b7e030222518dd21b4)
checks for RegisterSynchroMaterialRequire. That helper was
[added on November 26](https://github.com/Fluorohydride/ygopro-scripts/commit/af18472765c5d7b8824c30cfdcf52e17269efa94).
The released script (31439641) calls it unconditionally. It prevents
non-Synchro summons from the Extra Deck for the rest of the turn,
removing the set Fusion trap (101307078) from player 0's choices.

| Input | Record | Expected action in the November 1 recording                                  |
| ----- | ------ | ---------------------------------------------------------------------------- |
| 320   | 1122   | First different chain list. The trap is fourth. Both lists accept a pass.    |
| 408   | 1473   | Activate 88570004 at index 1 of 2906939, 88570004, 81560239.                 |
| 409   | 1476   | Reveal the only eligible spell, 81560239, then shuffle the hand.             |
| 410   | 1481   | Choose index 1 of 101307078 and 65961304. With only B2B left, index 1 fails. |

B2B then targets Tamayori in the graveyard with response 411.

## Scope and verification

Use the worker's dated script reader before creating the duel. An earlier
index can still be legal after a choice disappears. Waiting for a rejected
input could therefore replay a different action silently. Limit the change
to YRP2 start times from the conditional prerelease revision up to the
helper change, a prerelease copy mapped to 31439641, no direct copy of that
released card in any Main Deck, and the known SHA-256 of the released
script. Commit dates approximate deployment.
Skip only that registration for this import. Keep current display strings,
all other uses of the helper, the original response bytes and the normal
retry and cancellation paths. Live packets, YRP3D and comparison rules
are unaffected.

Test both time boundaries, original card identity, tag decks, unknown
scripts and composition with the Amazoness Call rule. Compare the candidate
order and all 431 responses against the historical run. Use the unmodified
December 14 snapshot for the [full lobby comparison](yrp-state-comparison.md).
Check that the lobby opens playback and a genuinely invalid choice still
fails.
