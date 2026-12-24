# A guided tour of the deck editor

The shortcuts tooltip covers only a few mouse gestures. A player entering /build also needs to find the library, filters and public decks without losing a draft. A button in the page header starts a repeatable, nine-step tour once the database is ready. Next advances even when a target is empty or offline. Close, Escape and Finish leave the editor usable. No completion flag is persisted.

## Ownership and actions

Workbench owns the current step and the visible database tab. It reveals the card tab for search, add and filter, and the public tab for finding and using decks. DeckDatabase retains both query strings and the existing search and pagination logic. The tour never selects a deck, edits the draft, publishes, saves, changes an account or clicks through a confirmation. Switching tabs can trigger the normal read of public results. Keep private searches private when a player previously chose the personal scope.

Use actual search cards, the last Main Deck card and the Side Deck drop area, the import button, the filter button, local deck actions and public results. Prefer an eligible Main Deck card. Recheck limits after edits and fall back to an eligible Extra Deck result or a new search. While showing a move, fit the Extra Deck in one row and scroll only as far as the Side Deck heading so both ends stay reachable. Use the editor’s drop check to explain when the Side Deck needs space first. A missing result, empty deck, collapsed library or personal scope needs an available starting control and recovery instructions. Follow open menus and the touch inspector. Leave dialogs in charge of their inputs and dismissal. The existing mouse and touch actions remain available during the tour.

Render the callout outside the scaled lobby. Measure visible controls in viewport pixels after React commits, reveal new targets inside nested scrollers, and follow layout, scroll, visual viewport and result changes. A non-interactive highlight must allow clicks and drags. Account for the offset of the fixed layer when Safari pans above the keyboard. If the keyboard leaves little space, allow the instructions to scroll. Keep the callout clear of the indicated controls, including both ends of a move, and keep navigation reachable on a phone.

## Compatibility and checks

The Chinese tab, first publication action and cloud save button use consistent Deck Plaza terminology. A local deck is published from its saved library entry. The guest shortcut uses the same publication wording and opens the existing sign-in prompt. Saving an owned cloud record keeps its visibility. A public preview from someone else saves a new local copy. Existing store and MDPro permission checks, unsaved-edit prompts and the separate side-deck screen stay in place. Translate new tour text in all four languages.

Unit-test callout placement and edges. In Chrome, advance all nine steps, inspect anchors on desktop and touch layouts, close mid-edit, exercise shortcuts and dragging, import YDK, filter, publish through an isolated test account, search, open and copy a result. Assert that browsing produces no writes. Recheck library and online-deck regressions, type checking, lint and build. Verify the built preview on iOS Safari and record live-service coverage separately from mocked responses.
