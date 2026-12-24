# Touch input in the deck editor

## Browsing and editing

In /build the drag backend treats the first movement on a search result as a drag and cancels browser scrolling. Keep touch movement from this grid out of the backend. The browser can then scroll the existing results viewport, suppress taps after a pan and handle pinches. Mouse dragging and drags starting inside a deck still go through React DnD. Keep the existing 196-card pages and scroll the results viewport to the top on a page change.

Show two labeled quantity controls whenever a player opens a card from the database or the draft on a phone or any device with a coarse pointer, including a touchscreen paired with a mouse. Each has a minus button, live count and plus button. The primary zone is Main Deck or Extra Deck according to the card type. Side Deck has an independent counter. Leave the card open through edits, including after the last removal. Read exact card IDs from the live draft and remove the last matching copy so adding then removing preserves the original order and alternate artwork. Disable removal at zero. New copies use the same destination, validation and append path as mouse shortcuts, including the shared copy limit across zones and aliases. Keep rejected edits visible with the existing message. The between-games side-deck panel retains its separate move action.

## Reading and closing

The compact editor inspector remains mounted during a leftward or downward exit. Dismiss only for a deliberate single-finger gesture. Downward dismissal must start at the top of the text. A finger reading back to the top cannot continue into a dismissal. Cancel recognition on additional touches or cancellation. Use native vertical scrolling for the text and contain overscroll. Close immediately when motion is disabled in system or application settings, even during an exit. Discard a pending exit when another card replaces the inspector. At 768 CSS pixels and above, reserve the navigation rail and compensate for the lobby scale so that the buttons retain their touch size. The database owns the query and page throughout. Its viewport and the editor stay mounted.

## Verification

Exercise direction, distance and reading boundaries in unit tests. On a phone viewport, swipe over a result, go to page two and back, and check the first card and active page. Compare all draft zones after additions, removals and a rejected fourth copy. Include an Extra Deck monster and a full Side Deck. Read a long effect on the second page, exit down and left, and verify the query, card position and page after each animation. Check desktop shortcuts, touch reordering, pinch zoom and side decking. In iOS Simulator Safari, verify a first visit using only touch to search, edit both zones and change pages. Inspect recordings of both exits.

## Landscape reading

Increasing the sheet height alone leaves a blank area alongside a spell or trap and pushes its text below the artwork. In a landscape editor, put the printed card in a left column and let the facts and effects share the right column. Wrap the facts at field boundaries. Keep the sheet body as the only scrolling region so reading and downward dismissal still use the same scroll position. Place each zone label beside its quantity controls when the width allows, keeping the four 44 px targets and the live counts visible. Scope the change to the editor. Portrait layout, the between-games reader and mouse-only desktop views retain their existing arrangements.

At 844 × 390 and 667 × 375, open a spell with a single field. Check that the first effect line fits beside the artwork before any scrolling. Open a monster with more fields, read to the end, and use both zone controls. Rotate with the inspector open and verify that the text and controls remain reachable.
