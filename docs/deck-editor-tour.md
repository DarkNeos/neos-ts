# A guided tour of the deck editor

The shortcuts tooltip covers only a few mouse gestures. A player entering /build also needs to find the library, filters and public decks without losing a draft. On the first visit to /build in a browser profile, start a ten-step tour when the card database is ready. If another tab shows it during the opening curtain, skip the pending automatic start. The header button always allows another run. Next advances even when a target is empty or offline. Close, Escape and Finish leave the editor usable.

## First visit

Workbench uses the same start action for the initial visit and manual replay. Wait for the database and for the opening curtain or route transition to finish. Keep the callout hidden during a blocking dialog, including an unsaved draft confirmation from the lobby deck link. Remember the first visible step immediately so closing early, leaving mid-tour or finishing all count as a visit. Later route entries and reloads stay quiet, and the player can restart at Search from the header.

Use an origin-local preference, independent of accounts, drafts and cloud data. Other browser profiles and cleared site data start fresh. Fall back to the current tab if persistent storage is unavailable, and to the document if both storage types are blocked. Automatic display must never publish a deck or bypass a confirmation.

## Ownership and actions

Workbench owns the current step and the visible database tab. It reveals the card tab for search, add and filter, and the public tab for finding and using decks. DeckDatabase retains both query strings and the existing search and pagination logic. The tour never selects a deck, edits the draft, publishes, saves, changes an account or clicks through a confirmation. Switching tabs can trigger the normal read of public results. Keep private searches private when a player previously chose the personal scope.

Use actual search cards, the last Main Deck card and the Side Deck drop area, the import button, the filter button, local deck actions and public results. Prefer an eligible Main Deck card. Recheck limits after edits and fall back to an eligible Extra Deck result or a new search. While showing a move, fit the Extra Deck in one row and scroll only as far as the Side Deck heading so both ends stay reachable. Use the editor’s drop check to explain when the Side Deck needs space first. A missing result, empty deck, collapsed library or personal scope needs an available starting control and recovery instructions. Follow open menus and the touch inspector. When the last copy is removed, point to the open inspector’s close button before returning to the deck underneath. Leave dialogs in charge of their inputs and dismissal. The existing mouse and touch actions remain available during the tour.

Render the callout outside the scaled lobby. Measure visible controls in viewport pixels after React commits, reveal new targets inside nested scrollers, and follow layout, scroll, visual viewport and result changes. A non-interactive highlight must allow clicks and drags. Account for the offset of the fixed layer when Safari pans above the keyboard. If the keyboard leaves little space, allow the instructions to scroll. Keep the callout clear of the indicated controls, including both ends of a move, and keep navigation reachable on a phone.

## Changing the environment

After Import and before Filter, highlight the real Environment selector in
the deck header. Keep the options and the adjacent banlist readable while
the player explores the formats. Explain what selecting 1103 does to search
and the banlist. The existing selector and banlist store own that choice.
Advancing or closing the tour must not change it, request a historical
database or reset a draft. Preserve the first-visit preference. Returning
players can replay the updated tour from the header.

Check the sixth step on a fresh phone and during manual replay. Try opening
the menu, selecting 1103 and advancing to Filter. Also cover skipping this
step without changing the format, and the last step's Finish action.

## Compatibility and checks

The Chinese tab, first publication action and cloud save button use consistent Deck Plaza terminology. A local deck is published from its saved library entry. The guest shortcut uses the same publication wording and opens the existing sign-in prompt. Saving an owned cloud record keeps its visibility. A public preview from someone else saves a new local copy. Existing store and MDPro permission checks, unsaved-edit prompts and the separate side-deck screen stay in place. Translate new tour text in all four languages.

Test a fresh phone and desktop, reload during the guide, close and return through the lobby, and verify manual replay. Check blocked storage and a deferred database response. Unit-test callout placement and edges. In Chrome, advance all ten steps, inspect anchors on desktop and touch layouts, close mid-edit, exercise shortcuts and dragging, import YDK, filter, publish through an isolated test account, search, open and copy a result. Assert that browsing produces no writes. Recheck library and online-deck regressions, type checking, lint and build. Verify the built preview on iOS Safari and record live-service coverage separately from mocked responses.
