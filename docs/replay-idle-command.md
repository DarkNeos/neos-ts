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
