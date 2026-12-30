# CSS summon entrances

With animations enabled, a face-up normal, flip or special summon in a monster
zone can momentarily dim the field. Card 46986414 gets a violet seal and
89631139 gets a blue-white beam. The shapes are original CSS geometry. A
caption shows the database name and printed ATK and DEF. Later changes to
the monster's stats still belong to the field UI. Other cards, face-down or
overlaid cards and incomplete records keep the regular zone effect.

## Presentation and ordering

The three game handlers pass the metadata they already look up to
`displaySummonEffect`. Both the socket and local replay dispatcher await
this same function. The single active effect owns a small caption snapshot
and its variant. A portal keeps text upright outside the transformed mat.
The final pulse uses the existing field coordinates, including after swapping
perspective. Neither layer handles clicks.

The prototype spends 1,000 ms at the default speed on one entrance, replacing
the usual 120 or 220 ms wait for these two cards. A quarter is for entry, half
for reading and a quarter for the return to the field. The CSS changes only
opacity and transforms in synchronized steps (16 intervals at normal speed).
No application frame loop, images, fonts, audio, new requests or persistent
layers are needed. Animation speed and replay speed scale the existing
presentation delay and CSS together. The existing dialog cleanup releases
the queue on reset, backgrounding, disabling animations or unmount. A stale
timer cannot finish a later summon. Rebuilding and catch-up skip the effect.

## Verification

Run the unit suite and the Chrome summon cases in `chain-visibility.spec.ts`. Check that successive messages wait for
the corresponding effect, the caption matches its card, a prompt can be
answered, and seeking restores the board without replaying an entrance.
Compare the same sequence on the base and feature builds in Chrome, measuring
visual changes separately from frame pacing, CPU, heap and bundle sizes.
Use geometric card placeholders for recordings. Try a slower animation speed
to inspect the two designs and disable animations to skip them entirely.
