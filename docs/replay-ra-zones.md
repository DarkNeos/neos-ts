# Replaying Ra's monster zone choices

The lobby reconstructs a local YRP before opening the board. In 01512.yrp
(YRP2, 2026-11-01 17:07:07 UTC), player 0 activates 101307030 as chain
link 2 after 66122213. Response 373 discards two cards. The next prompt
at record 1303 rejects response 374 and the lobby cannot start playback.

## Why the number of prompts matters

The [MyCard prerelease script at recording time](https://code.moenext.com/mycard/pre-release-database-cdb/-/blob/51eaf61ca6c45b2d2d450a5525e3d3a33827cb4a/script/c101307030.lua)
asked for one opposing main monster zone per discarded card. Each choice
excluded the previously selected zones. This applied from the
[first revision](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/37bd077c855b172db3d71f66a97748b7e2003924)
until [November 11](https://code.moenext.com/mycard/pre-release-database-cdb/-/commit/c65098e827c24773fc1b919e2348800c4857cdef).
The December 14 snapshot maps the temporary code to 10000100. Its
[released script](https://github.com/Fluorohydride/ygopro-scripts/blob/032545d1b1911be036e1017202eba4fdca112fe7/c10000100.lua)
asks for all zones together.

A five-argument [SelectField](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/libduel.cpp)
produces one SelectDisField prompt. The [core](https://github.com/Fluorohydride/ygopro-core/blob/5b97f8c4fb567c4e71716f5e11ba0e2a172b1981/playerop.cpp)
validates one controller, location and slot triple per requested zone
in the same response buffer. The wrapper clears the buffer between
responses. A three-byte response to a two-zone prompt leaves the second
location zero and the core emits Retry before reading response 375.

| Response | Bytes    | Historical prompt                        |
| -------- | -------- | ---------------------------------------- |
| 373      | 02 01 00 | SelectCard, hand indices 1 and 0         |
| 374      | 01 04 00 | SelectDisField, count 1, mask 0xfffaffff |
| 375      | 01 04 02 | SelectDisField, count 1, mask 0xfffbffff |

## Import boundary

Run the supplied scripts first so an accepted packed choice always wins.
On rejection, check the YRP2 time window, current chain source, multi-zone
prompt and single triple. Restore only the selection loop in the known
released script revision for this import. Keep the released set code,
discard and resolution logic. Restart the worker's duel from the same seed
and original inputs, as for the [Winda compatibility path](replay-winda-materials.md).
The core still validates every choice. Keep the archive, response cursor
rules, comparison, live protocol and YRP3D playback unchanged.

## Verification

Exercise the time bounds, script identity, prompt and response shapes,
and repeated selection of the same zone. Compare the original lobby
import in Chrome with the unchanged resource snapshot. Check both
masks, the prompt after the two choices, all 382 inputs and the final
paired board. Record the lobby failure and successful playback.
