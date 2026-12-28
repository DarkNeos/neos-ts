# Home, duel lobby and deck editor

The visual reference is the [Endfield official site](https://endfield.hypergryph.com/). Its desktop cover combines a narrow white navigation rail, edge-to-edge key art, a title on the right and a compact action dock at the bottom. The gameplay section pairs oversized display type with panoramic pictures and high-visibility edge strips on a light background. Its mobile cover switches to a white top bar, centered title and bottom controls.

## Application to Neos

Home uses that composition with a new full-bleed illustration of Elemental HERO Neos in a duel arena. The card-and-eye NEOS mark, black title plate, yellow accents and blue light passing through the scene establish the identity. A bottom dock holds the Start game action. A static composition is available under reduced motion and the in-game animation switch.

The lobby uses the reference's gameplay-section hierarchy. Both queues are directly actionable illustrated panels with a colored edge. Deck selection and editing sit alongside the heading. A ruled directory exposes rooms, spectating, solo play, replays and appearance. Desktop navigation expands to show text on hover or keyboard focus. On phones these routes reflow at device width and expose navigation through a menu.

## Behavior and verification

Layout still initializes resources and restores the account. Start game opens the lobby immediately for guests and signed-in players. See [guest access](guest-lobby-and-decks.md) for sign-in prompts. Match keeps the existing queue callbacks, room connections, replay dialogs, conditional previous-replay download and deck selector. Its mode controls are native buttons. Decorative layers ignore pointer input. Existing automation IDs and translation namespaces remain available.

Check both account states, the SSO return URL, start navigation, both queue entries, deck selection, replay open/close and focus restoration. Check phone navigation, long translations, motion preferences and the logo at navigation and poster sizes. Run unit tests, Chrome browser tests, type check, lint and build. Capture both routes from a standalone build for human approval.

## Shared navigation and deck preparation

The reference rail keeps its footprint while the white panel extends over the scene. Icons and the compact brand stay anchored. On a 1440 px desktop the reference exposed labels over a 300 ms expansion with a 200 ms fade. Neos expands on pointer entry or visible keyboard focus and folds on exit. Clicking a route must not hold it open through mouse focus. A compact-mode control and the mobile menu provide explicit alternatives. The account menu uses the same monochrome surface, icon gutters and active markers.

The shared layout shows a short logo and line reveal on the first entrance to the home, lobby or editor per document. It takes no focus and cannot intercept input. The operating system motion preference and game animation setting bypass it. MC queues require the card database to be ready.

The lobby pairs panoramic queue art with a live preview of the selected deck and its three section counts. The library store owns the selection, including cached and partially loaded cloud entries. The editor reuses the library, draft, rules, search, drag-and-drop and training components in a three-column workbench. The workbench follows the shared rail on desktop and allows vertical access to all panels on narrow screens.

Verify the hover, pointer exit, keyboard, compact mode, account menu, first entrance and reduced motion. Verify deck selection updates the preview and edit, search, save and training controls remain reachable on the build route. Capture all three standalone pages.

### Inside the workbench

The library and search browser use separate off-white panels around a dark card mat. The draft name, save state and save action share the top row. Order and reset controls sit below the name. Rules and training remain independently accessible. Main, extra and side zones have a section heading above their cards with a live count. These headings are optional in the shared zone so side decking retains its existing layout.

Card and MDPro searches are two persistent source buttons. Source-specific controls appear below the search field. Online results show a case thumbnail, full deck name and contributor in a responsive list. Case artwork falls back to a bundled case, and keyboard activation uses the same preview and unsaved-draft checks as a click. Verify switching sources, pagination, keyboard preview, missing case artwork, the save flow and all three drop targets.

Clicking a card search result sets the editor's selected card and opens its detail panel. The result handles the primary click after the shared card's drag check. Middle and right mouse buttons keep their deck-add shortcuts. To verify, move the pointer into the first result from the left with the panel closed, then click it. The panel should open with that card's name and effect. Hover over a second result and check that the first card stays visible until the second result is clicked.

### Settings and overlapping panels

The system settings dialog shares a dark title strip and four selectable sections across all entry points. Desktop uses a vertical section menu and phones use horizontal tabs. Each audio channel has a labeled toggle and an independently adjustable level with its current percentage. Disabling animation also disables its speed control. Language choices show their native names and current selection. The editor creates its own stacking context so the expanded navigation stays above card details. Side decking keeps the persistent detail panel next to the field.

### Room and mode dialogs

The six lobby tools share the settings dialog's responsive frame, focus management and scoped light palette. Private rooms separate hosting from joining: the host sees a copyable personal code, match parameters and deck rules; a guest needs only the friend's code. The generic server connection form keeps its saved address and validation. Spectating uses selectable player pairs with live search. Solo play pairs an opponent picker and optional deck preview with its two server actions. The replay drop area retains file selection, extraction and cancellation. Appearance separates four equipped sleeve slots from the searchable catalog. Check every entry at desktop and phone sizes, keyboard access, the resulting room requests, replay actions and saved sleeve choices.

### Single-player opponent selection

The instructions below the AI picker and the version note below the deck push the server buttons down. On `/match`, `Match` owns the selected opponent and both server actions. `SinglePlayerContent` renders the labeled picker and adds a deck preview only for a named opponent. The preview ends with the card zones. With random AI selected, the picker ends the dialog body. The shared dialog padding separates it from the footer. This applies in all four languages and leaves the connection flow and AI identifiers unchanged.

On desktop and phone, check the initial random selection, choose a named AI and return to random. Check that the deck title, counts and cards remain visible for the named AI, no instructions or version note take up space, and both server buttons still start the expected session.

### Waiting room seats and readiness

The waiting room uses the same paper surface, ink header and high-contrast action color as the lobby. Player IDs and server-confirmed readiness share a seat card, with deck selection and chat alongside the roster. Empty seats have an explicit text state. A direct visit without a session offers a return to the lobby.

The server seat number identifies a participant. The participant role identifies the local seat independently of the order in which names and readiness arrive. Spectators see the occupied seats once each and have no ready action. The Koishi entry menu sends four navigation labels as spectator seats. In that entry state the UI shows the connecting nickname and an unoccupied opponent slot. Duel-board orientation and replay perspective retain their existing semantics.

### Deck selector

Both the duel lobby and waiting room use the same searchable deck selector. An opaque paper panel groups cloud and local decks, marks the selected deck with a check and keeps refresh beside its cloud status. The selection remains keyed by the library entry ID so duplicate names are independently selectable. The underlying combobox retains keyboard navigation, search and mobile tap behavior. The lobby edit action shares the height and border treatment of the selector.

### Route shutters and keyboard focus

The layout tracks navigation by the first path segment. When another section loads, the shutters cover the outlet and its controls become inert. The rail remains available to change or cancel the destination. Navigating during the initial logo screen hands the covered area to the route shutter. A ready lobby destination can commit its URL immediately. The outlet retains the previous page until the shutters have closed, then reveals the destination as they part. Cancellation reopens the current page. Live duel and waiting room routes mount immediately for session processing. Repeated visits to cached pages use the same sequence. Moving between match subpaths keeps the current page interactive.

The shared settings, lobby and duel dialogs take keyboard focus on entry so Escape works during the animation. The modal restores focus to the opener on close. Re-enabling motion in an open panel takes effect on its next entrance. With motion enabled, the panel fades in within 240 ms and the title rule and emblem finish their own animations. Both the operating system's reduced-motion preference and the game animation switch give these dialogs a static panel and title. Duel masks keep the field in focus behind the panel.

Chrome regression tests gate the deck editor's strings response, click the covered replay control, cancel from the rail and sample shutter movement across a route commit. Keyboard tests open settings and replay deck extraction, dismiss them with Escape and check the opener. Duel prompt tests also sample opacity on the first and second opening at desktop and phone sizes.
