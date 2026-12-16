# Restoring Tamayori's prerelease summon choices

The lobby reconstructs YRP files before it opens the duel view. In 01738.yrp,
the core rejects a card selection at an empty chain prompt. The first changed
choice is much earlier. After Tamayori (101307018) resolves, the current script
restricts Extra Deck summons to Synchro Summons with a Level 1 Tuner. That
removes S:P Little Knight (29301450) from the front of the summon list.

| Zero-based response | Recorded bytes | December 14 snapshot        | Historical behavior               |
| ------------------- | -------------- | --------------------------- | --------------------------------- |
| 553                 | 05 00 02 00    | Eight summons, activation 2 | Nine summons, same activation     |
| 578                 | 01 00 06 00    | Summon 101307039            | Summon 43419178                   |
| 582                 | 01 00 00 00    | Position for 101307039      | Position for 43419178             |
| 585                 | 00 00 00 00    | Decline 38114652            | Choose 38114652 from two triggers |
| 586                 | 01 00          | Empty chain rejects input   | Target 40366667 in the Graveyard  |
| 587                 | 00 00 00 00    |                             | Activate 43419178                 |

The YRP2 header dates this game to 2026-11-01 20:54:30 UTC. The
[prerelease package](https://github.com/ElderLich/Pre-Release-Translations/tree/c00aae6dcbad8bf2ffb1ca2a58869f321932f7b3/EN)
from that day calls the restriction only if the helper exists. Both upstream
and MyCard script histories first include it on
[November 26](https://github.com/Fluorohydride/ygopro-scripts/commit/af18472765c5d7b8824c30cfdcf52e17269efa94).
The [released card](https://github.com/Fluorohydride/ygopro-scripts/commit/032545d1b1911be036e1017202eba4fdca112fe7)
calls it unconditionally. With either koishipro-core.js 1.5.5 or 2.0.1, the
snapshot fails at 586. The prerelease cards and the earlier procedure.lua
consume all 601 responses. Using those cards with the newer procedure still
fails. The recording has no manifest, so the upstream date estimates when a
server first used the helper.

## Scope

Inspect the original decks before the worker maps temporary IDs to released
scripts. For dated YRP2 recordings before the helper was added, with temporary
Tamayori and no released copy in any Main Deck, omit that registration in the
known revision of c31439641.lua. The core reads this path via the released
alias. Keep the current effect strings and other procedures. Compose with the
existing historical reader, including on worker retries. Keep unknown scripts,
the archive, responses, seed, core validation, live duels and YRP3D unchanged.

## Verification

Test the date, deck and digest boundaries, reader composition and isolation.
Use the [lobby comparison](yrp-state-comparison.md) with the original snapshot.
Check the first changed list at checkpoint 1432 (record 2046), the choice at
1483 (record 2112), the material trigger and target at responses 585 and 586,
and all paired boards until response exhaustion. Record the lobby import on
both commits and play through the summon and attack on the fixed build.
