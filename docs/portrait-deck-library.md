# Local decks in the portrait deck editor

On /build the phone layout stacks the library above the editor. The library used to get 32vh, capped at 280px, including the toolbar and search field. Inside the remaining space, both group buttons, a cloud error and the empty message can leave only a sliver of the first local deck. The editor starts below the library. The clipping occurs inside the library's scroll viewport.

## Layout

In portrait at up to 767 CSS pixels wide, let the toolbar and search field take their natural height and size the scrolling region separately. Keep room for the two group buttons, a wrapped timeout message, the empty message and a complete local row. Short lists can shrink and longer lists scroll within the library. Cap the list at 28vh, with a 220px floor for the cap on short phones and a 260px ceiling on tall ones. Keep the existing ScrollableArea, deck ordering and touch controls. Landscape and desktop keep their existing dimensions.

DeckSelect renders both groups from deckLibraryStore. The store still owns search and collapsed preferences. A failed personal list request can finish after mount, so allow the status paragraphs to reflow without measuring them on click. If the cloud list is long, the local group button can sit at the very bottom of the viewport. On an explicit expansion in portrait, reveal the first local row with nearest-edge scrolling after React commits the rows. Leave the scroll position alone during search, restoration and other renders. Selecting a local deck continues through Workbench and deckDraftStore without a cloud retry.

## Verification

Use an empty search, three distinct local decks and a simulated timeout with no cached cloud records. Check the initial view and collapse and reopen Local Decks while My Cloud Decks stays expanded. Check full row visibility before any tap that could scroll it into view, swipe within the list and select the last deck. Verify the current deck in the page header and the editor. Repeat on a narrow screen with a wrapped message and in portrait iPhone Safari. Also expand Local Decks below eight cloud decks with the group button at the bottom of the list. Run the deck library and editor browser suites and the unit suite.
