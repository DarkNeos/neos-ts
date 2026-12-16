# Special Summons after Tamayori in prerelease YRP2 games

The lobby reconstructs a YRP in a worker before opening playback. In
01724.yrp the original input at response 94 requests Special Summon 6.
The December 14 resources produce six choices. Replay import therefore
stops before the player can see the duel.

## Where the lists diverge

Tamayori (101307018, released as 31439641) activates in player 0's Monster
Zone at record 286. The [prerelease script](https://code.moenext.com/mycard/pre-release-database-cdb/-/blob/8c0b471f960419ccd09f9aea9196f616462b2c32/script/c101307018.lua)
checks whether RegisterSynchroMaterialRequire exists. The [October
procedure](https://code.moenext.com/mycard/ygopro-scripts-888/-/blob/0be9a8ac948f6ac38f4ed3ba45d439290d04415a/procedure.lua)
lacks that helper. The released script registers the restriction
unconditionally. It prevents non-Synchro summons from the Extra Deck
for the rest of the turn, excluding the Link Monster 29301450.

| Checkpoint | Record | Response | December 14          | With the prerelease behavior |
| ---------- | ------ | -------- | -------------------- | ---------------------------- |
| 222        | 311    | 88       | Five Special Summons | Six, starting with 29301450  |
| 237        | 331    | 94       | 38331244 at index 5  | 38331244 at index 6          |
| 239        | 333    | 95       | Import stopped       | Return the set card 37839434 |
| 246        | 346    | 98       | Import stopped       | 38331244 in Monster Zone 3   |

Response 88 activates 38114652 at index 2 in a separate list. Its search,
shuffles and chain end agree in both runs. The earlier change in Special
Summons becomes decisive only after the search. The Synchro Monster
101307039 remains available in both lists.

## Recovery boundary

Use the supplied scripts first. After a core rejection, check for the
first out-of-range Special Summon index in an idle command and the same
player's prerelease Tamayori field effect earlier this turn. Limit this to
YRP2 start times from the [guard addition](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/dc69d17c79d71aa2c7b0e7b7e030222518dd21b4)
until the [November 6 merge](https://code.moenext.com/mycard/ygopro-scripts-888/-/commit/fe5acc9312fd74a31c6c7fb196eba348db06e33f)
that includes the helper. These dates estimate availability. The recording
has no server script manifest.

Match the exact released script digest and omit only the helper call for
this import. Keep the released descriptions and alias bridge. Use the
existing single retry with a fresh duel, original seed and unmodified
responses. A second rejection still stops the import. The diagnostic
observer starts over at the new opening batch. The archive, live protocol,
YRP3D playback and comparison rules stay unchanged.

## Verification

Test the date limits, wrong effect, player, turn, command, index, script
revision and reader isolation. Run the [lobby comparison](yrp-state-comparison.md)
on the original recording and unchanged December 14 snapshot. Check the
two lists, the return to hand, the summon and all 654 paired boards through
record 887 after 252 inputs. Record the lobby failure and the successful
import at normal speed from player 0's perspective.
