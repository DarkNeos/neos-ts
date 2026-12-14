# Preserving activation choices in YRP playback

## Failure and boundaries

The lobby imports 22032.yrp through the local replay worker. Response 55
(zero based) selects activation 1 from the main phase command. With the
December resource snapshot the engine activates a graveyard effect, then
offers the opponent a chain. Response 56 is the two bytes 01 01, a card
selection. It cannot answer this chain prompt. Both the 1.5.5 report and
the 2.0.1 engine stop at checkpoint 169.

Using the eight prerelease scripts from package 29.34 still leaves the
same failure. The difference is in an older, already released spell.

## Script revision

The [November 28 update to Amazoness Call](https://github.com/Fluorohydride/ygopro-scripts/commit/cef0812a4caee1c5d99438bdd8da28cf1e163c8d)
added a battle phase condition to the graveyard effect of card 57312333.
On the first turn this removes an activation from the main phase list.
Restoring the preceding script puts the hand effect of 101307008 at
index 1. It asks for a target before player 1 can chain 40366668. Later
the same graveyard effect puts 66011101 at index 3 for response 81.

For version 1 YRP2 headers, the codec calls the unsigned start time at
offset 20 `hash`. See [ReplayHeader](https://github.com/Fluorohydride/ygopro/blob/529d698e0202ecb9327ab9c6d0b64aa7283a0ed4/gframe/replay.h)
and the [duel writer](https://github.com/Fluorohydride/ygopro/blob/529d698e0202ecb9327ab9c6d0b64aa7283a0ed4/gframe/single_duel.cpp).
The file gives 2026-11-16 05:57:21 UTC. Use the upstream script commit
times as the compatibility window for the
[preceding revision](https://github.com/Fluorohydride/ygopro-scripts/commit/c710468a02ce50c16c53a17443fb401cce07b248).
A server can deploy later, so the timestamp is an approximation.

The local script reader for that duel reverses the known
one-line addition only next to the matching cost in this card's script.
With the supplied archive, this gives a byte-for-byte match with the
preceding revision. Unknown headers, unaffected scripts and newer
recordings use the supplied bytes. This leaves the shared archive, card
redirects, responses, live duels, YRP3D playback and comparison rules
unchanged. The engine still rejects incompatible responses.

## Verification

Run `npm run test:unit` for the header and Lua boundaries. In
`npm run test:replay-comparison`, the same two responses select the second
activation and a card. The historical fixture reaches the next chain with
7500 LP on both boards. For the later date the first activation is absent
and the engine must reject the out-of-range index.

Compare 22032.yrp through the [lobby runner](yrp-state-comparison.md) with
the December snapshot. Verify the selections above, all 619 responses
and a paired board at every checkpoint. The original recording resources
are unavailable.
