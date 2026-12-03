# Home and duel lobby

The home page introduces the Yu-Gi-Oh! client and takes the player to MyCard sign-in or the duel lobby. The lobby previously gave every mode equal space. A player should be able to identify their deck and both matchmaking queues before exploring rooms, spectating, or replays.

## Presentation

The two routes share a midnight-blue field grid, electric-blue focus outlines and a navigation bar. Home pairs a new NEOS wordmark and the existing Elemental HERO Neos illustration with a single account-dependent action. A framed star field and summoning rings anchor the illustration. The lobby puts deck selection and editing beside its heading. Competitive and casual matchmaking each get a large illustrated button. Six smaller buttons retain the room, spectator, solo, replay and appearance tools. A saved duel still exposes the previous replay download. The inactive development placeholder can be removed.

The shared vector logo combines a fan of card frames, a faceted eye and a slanted four-letter wordmark. It keeps the existing asset URL, scales from the navigation link to the home hero, and has a dark outline for the README on light backgrounds.

A slowly drifting blue light sits behind both routes. A perspective grid marks the field plane, and the segmented ring around Neos rotates independently of the artwork. The layers ignore pointer input, keep the labels stationary and become static for reduced motion or the in-game animation switch.

The page owns scrolling. Text wraps, the columns collapse on smaller screens, and portrait layouts use the device width. Decorative art is excluded from accessible names. All actions use native controls with visible keyboard focus. Text uses the existing translation namespaces.

## State and compatibility

Layout still initializes resources and restores the account. Home waits for SQLite readiness and calls the existing SSO URL builder or navigates to `/match`. Match continues to own matchmaking progress and its dialogs. The deck library, replay import, room connections, route loader, test IDs and session cleanup keep their current contracts.

## Verification

Exercise sign-in routing with a signed-out browser and the start action with a signed-in session. In the lobby check both queues, open and dismiss the deck selector and replay dialog, and check navigation by keyboard. Inspect both routes at desktop and phone widths, including long localized text. Run the relevant browser tests, unit suite, type check, lint and build. Capture both pages from the retained build for human review.
