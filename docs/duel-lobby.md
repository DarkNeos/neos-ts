# Home, duel lobby and deck editor

The visual reference is the [Endfield official site](https://endfield.hypergryph.com/). Its desktop cover combines a narrow white navigation rail, edge-to-edge key art, a title on the right and a compact action dock at the bottom. The gameplay section pairs oversized display type with panoramic pictures and high-visibility edge strips on a light background. Its mobile cover switches to a white top bar, centered title and bottom controls.

## Application to Neos

Home uses that composition with a new full-bleed illustration of Elemental HERO Neos in a duel arena. The card-and-eye NEOS mark, black title plate, yellow accents and blue light passing through the scene establish the identity. A bottom dock holds sign-in or start and the supported clients. A static composition is available under reduced motion and the in-game animation switch.

The lobby uses the reference's gameplay-section hierarchy. Both queues are directly actionable illustrated panels with a colored edge. Deck selection and editing sit alongside the heading. A ruled directory exposes rooms, spectating, solo play, replays and appearance. Desktop navigation expands to show text on hover or keyboard focus. On phones these routes reflow at device width and expose navigation through a menu.

## Behavior and verification

Layout still initializes resources and restores the account. Home waits for SQLite readiness before enabling sign-in or start. Match keeps the existing queue callbacks, room connections, replay dialogs, conditional previous-replay download and deck selector. Its mode controls are native buttons. Decorative layers ignore pointer input. Existing automation IDs and translation namespaces remain available.

Check both account states, the SSO return URL, start navigation, both queue entries, deck selection, replay open/close and focus restoration. Check phone navigation, long translations, motion preferences and the logo at navigation and poster sizes. Run unit tests, Chrome browser tests, type check, lint and build. Capture both routes from a standalone build for human approval.

## Shared navigation and deck preparation

The reference rail keeps its footprint while the white panel extends over the scene. Icons and the compact brand stay anchored. On a 1440 px desktop the reference exposed labels over a 300 ms expansion with a 200 ms fade. Neos expands on pointer entry or visible keyboard focus and folds on exit. Clicking a route must not hold it open through mouse focus. A compact-mode control and the mobile menu provide explicit alternatives. The account menu uses the same monochrome surface, icon gutters and active markers.

The shared layout shows a short logo and line reveal on the first entrance to the home, lobby or editor per document. It takes no focus and cannot intercept input. The operating system motion preference and game animation setting bypass it. Card database progress remains attached to the sign-in action.

The lobby pairs panoramic queue art with a live preview of the selected deck and its three section counts. The library store owns the selection, including cached and partially loaded cloud entries. The editor reuses the library, draft, rules, search, drag-and-drop and training components in a three-column workbench. The workbench follows the shared rail on desktop and allows vertical access to all panels on narrow screens.

Verify the hover, pointer exit, keyboard, compact mode, account menu, first entrance and reduced motion. Verify deck selection updates the preview and edit, search, save and training controls remain reachable on the build route. Capture all three standalone pages.

### Inside the workbench

The library and search browser use separate off-white panels around a dark card mat. The draft name, save state and save action share the top row. Order and reset controls sit below the name. Rules and training remain independently accessible. Main, extra and side zones have a section heading above their cards with a live count. These headings are optional in the shared zone so side decking retains its existing layout.

Card and MDPro searches are two persistent source buttons. Source-specific controls appear below the search field. Online results show a case thumbnail, full deck name and contributor in a responsive list. Case artwork falls back to a bundled case, and keyboard activation uses the same preview and unsaved-draft checks as a click. Verify switching sources, pagination, keyboard preview, missing case artwork, the save flow and all three drop targets.

### Settings and overlapping panels

The system settings dialog shares a dark title strip and four selectable sections across all entry points. Desktop uses a vertical section menu and phones use horizontal tabs. Each audio channel has a labeled toggle and an independently adjustable level with its current percentage. Disabling animation also disables its speed control. Language choices show their native names and current selection. The editor creates its own stacking context so the expanded navigation stays above card details. Side decking keeps the persistent detail panel next to the field.
