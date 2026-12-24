# Touch input in the deck editor

## Browsing and editing

In /build the drag backend treats the first movement on a search result as a drag and cancels browser scrolling. Keep touch movement from this grid out of the backend. The browser can then scroll the existing results viewport, suppress taps after a pan and handle pinches. Mouse dragging and drags starting inside a deck still go through React DnD. Keep the existing 196-card pages and scroll the results viewport to the top on a page change.

Record whether the inspector was opened from the database or the draft. Offer two explicit add actions for a database selection on touch screens. Use the same destination, validation and append path for these buttons and the existing mouse shortcuts. The primary destination is Main Deck or Extra Deck according to the card type. The other destination is Side Deck. Show the existing rejection reason and keep the card open on failure. Confirm a successful addition and return to the list. Draft cards and the side-deck move control keep their own actions.

## Reading and closing

The compact editor inspector remains mounted during a leftward or downward exit. Dismiss only for a deliberate single-finger gesture. Downward dismissal must start at the top of the text. A finger reading back to the top cannot continue into a dismissal. Cancel recognition on additional touches or cancellation. Use native vertical scrolling for the text and contain overscroll. Respect reduced motion and discard a pending exit when another card replaces the inspector. The database owns the query and page throughout. Its viewport and the editor stay mounted.

## Verification

Exercise direction, distance and reading boundaries in unit tests. On a phone viewport, swipe over a result, go to page two and back, and check the first card and active page. Compare all draft zones after individual additions and a rejected fourth copy, including an Extra Deck monster. Read a long effect on the second page, exit down and left, and verify the query, card position and page after each animation. Check desktop shortcuts, touch reordering, pinch zoom and side decking. Repeat browsing, adding and both exits in iOS Simulator Safari and inspect the recording.
