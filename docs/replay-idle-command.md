# Reconstructing historical idle commands

The lobby rebuilds a YRP in a worker before it can open the timeline. In
06824, response 27 (zero-based) is `05 00 03 00`. This requests activation
index 3. The December 14 resources offer only three activations at batch 78.

The two searches put 101307007 on the field and 50486289 in hand slot 3.
Those cards and their order agree across runs. The missing choice is in
the graveyard. On November 28 the [Amazoness Call script
change](https://github.com/Fluorohydride/ygopro-scripts/commit/cef0812a4caee1c5d99438bdd8da28cf1e163c8d)
added a Battle Phase condition to the graveyard effect of 57312333. It hides
the second choice on turn one. The November 5 recording expects the following
activation order.

| Index | Code      | Source         |
| ----- | --------- | -------------- |
| 0     | 101307053 | Graveyard 0    |
| 1     | 57312333  | Graveyard 1    |
| 2     | 101307007 | Monster Zone 0 |
| 3     | 50486289  | Hand 3         |

## Choosing the script

The codec calls the word at byte 20 `hash`. The [YRP2
header](https://github.com/Fluorohydride/ygopro/blob/128a55894/gframe/replay.h)
stores the duel start time there in Unix seconds. The recording has no script
manifest. Use the upstream change time as an estimate of the deployment date.
Limit this rule to timestamps from the [introduction of
YRP2](https://github.com/Fluorohydride/ygopro/commit/b3482765e4b68adaa5868a8d2e4c2fa8c883583c)
until the script change. A server using a different revision during this
interval can still produce incompatible recordings.

Before the first synchronous core read, check the SHA-256 of the supplied
script. For the exact revision above, removing the one added line reproduces
the upstream parent file byte for byte (SHA-256
`95ce17e3d1320f5a684e3f3e11bf4b06896fdf49aad1387b81f923aee004733d`).
Return that content only to this reconstruction, including retries for missing
prerelease dependencies. Use the supplied reader unchanged for other revisions,
missing dates, YRP1 and environments without Web Crypto. Leave the archive,
seed, card identifiers and input bytes untouched. Core rejections still stop
import. The live protocol, YRP3D playback and comparison rules are unchanged.

## Regression checks

Run `node --test tests/unit/replay-script-history.test.ts` for the date bounds,
unknown scripts and isolation between imports. Use the [lobby comparison
command](yrp-state-comparison.md) with the original file and unmodified
December 14 snapshot. Check the empty active chain after the earlier negation,
the four choices at batch 78 and the activation from hand in batch 79. All
371 boards must match through response 140 at record 504. The first turn's
unchanged hand shuffle adds one refresh on current main, so batch 78 ends at
record 121 instead of the original report's 120.

## A valid index followed by a rejected chain response

In 22032.yrp the command at response 55 requests activation 1. Both
script versions accept that index. The November 16 recording places
57312333 first, then 101307008 in hand and 101307053 in the graveyard.
Without the first entry the index selects 101307053. Player 1 can chain
40366668 immediately, but the next response, `01 01`, selects a card.
Both core 1.5.5 and 2.0.1 then reject it. Using just the eight prerelease
scripts from package 29.34 still produces the rejection.

Reuse the dated script reader above. Preserve the response bytes and
the core's validation of each prompt. The unit fixture uses three
synthetic graveyard actions with the real WASM engine. Only the middle
action asks for a card. Mock the known digest for that fixture, then
check that the same two inputs reach a chain prompt on the historical
date and produce a retry under the later rule.

Use the unmodified December 14 resources in the lobby comparison to
exercise the real script digest. Checkpoint 168 asks player 0 to choose
between 101307006 and 101307007. At checkpoint 171 player 1 can chain
40366668 from hand slot 0. At response 81 the fourth activation is
card 66011101. Verify all 1,542 paired boards through response 619 at
record 2076.
