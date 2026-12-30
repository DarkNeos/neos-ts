# CSS summon entrances

With animations enabled, face-up normal, flip and special summons in a monster
zone can briefly dim the field. The first prototype showed only light patterns,
so the figures were hard to identify. The revised version puts a distinct
creature in front of each effect.

| Printed ID | Foreground | Backlight |
| --- | --- | --- |
| 46986414 | An owl spellcaster rising into a casting pose | Violet seal |
| 89631139 | A diving, antlered storm dragon | Blue-white rays |

These are original fantasy illustrations made for this prototype. They do
not use card scans or video frames. The caption shows the localized database
name and printed ATK and DEF. Later changes to stats belong to the field UI.
Other cards, face-down or overlaid cards and incomplete records keep the
regular zone effect.

## Presentation and ordering

The three game handlers pass the metadata they already look up to
`displaySummonEffect`. Both the socket and local replay dispatcher await
this same function. The single active effect owns a small caption snapshot
and its variant. A portal keeps text upright outside the transformed mat.
The final pulse uses the existing field coordinates, including after swapping
perspective. Neither layer handles clicks.

The two transparent WebP cutouts are static local assets. With animations on,
the board requests them at low priority to give the first entrance time to
load. Image loading is independent of the packet queue. A missing image
leaves the light, caption and zone pulse in place. It cannot extend the wait.

The prototype spends 1,000 ms at the default speed on one entrance, replacing
the usual 120 or 220 ms wait for these two cards. A quarter is for entry, half
for reading and a quarter for the return to the field. The foreground and
backlight move independently on the same 16-step clock. CSS only animates
opacity and transforms. No per-frame application code or persistent
animation layers are needed. Animation speed and replay speed scale the
existing presentation delay and CSS together. The existing dialog cleanup
releases the queue on reset, backgrounding, disabling animations or unmount.
A stale timer cannot finish a later summon. Rebuilding and catch-up skip it.

## Verification

Run the unit suite and the Chrome summon cases in `chain-visibility.spec.ts`.
Check that both cutouts load, each caption matches its card, successive
messages wait for the corresponding effect, a prompt can be answered, and
seeking restores the board without replaying an entrance. Check the
presentation with a failed illustration request as well.
Compare the same sequence on the base and feature builds in Chrome, measuring
visual changes separately from frame pacing, CPU, heap and bundle sizes.
Use geometric card placeholders for recordings. Try a slower animation speed
to inspect the two designs and disable animations to skip them entirely.
