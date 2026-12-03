# Home and duel lobby

The visual reference is the [Endfield official site](https://endfield.hypergryph.com/). Its desktop cover combines a narrow white navigation rail, edge-to-edge key art, a title on the right and a compact action dock at the bottom. The gameplay section pairs oversized display type with panoramic pictures and high-visibility edge strips on a light background. Its mobile cover switches to a white top bar, centered title and bottom controls.

## Application to Neos

Home uses that composition with an original blue duel-arena landscape and the existing Elemental HERO Neos cutout. The card-and-eye NEOS mark, black title plate, yellow accents and blue light passing through the scene establish the identity. A bottom dock holds sign-in or start and the supported clients. A static composition is available under reduced motion and the in-game animation switch.

The lobby uses the reference's gameplay-section hierarchy. Both queues are directly actionable illustrated panels with a colored edge. Deck selection and editing sit alongside the heading. A ruled directory exposes rooms, spectating, solo play, replays and appearance. Desktop navigation expands to show text on hover or keyboard focus. On phones the two routes reflow at device width and expose navigation through a menu.

## Behavior and verification

Layout still initializes resources and restores the account. Home waits for SQLite readiness before enabling sign-in or start. Match keeps the existing queue callbacks, room connections, replay dialogs, conditional previous-replay download and deck selector. Its mode controls are native buttons. Decorative layers ignore pointer input. Existing automation IDs and translation namespaces remain available.

Check both account states, the SSO return URL, start navigation, both queue entries, deck selection, replay open/close and focus restoration. Check phone navigation, long translations, motion preferences and the logo at navigation and poster sizes. Run unit tests, Chrome browser tests, type check, lint and build. Capture both routes from a standalone build for human approval.
