# Touch input in the deck editor

## Browsing and editing

In /build the drag backend treats the first movement on a search result as a drag and cancels browser scrolling. Keep touch movement from this grid out of the backend. The browser can then scroll the existing results viewport, suppress taps after a pan and handle pinches. Mouse dragging and drags starting inside a deck still go through React DnD. Keep the existing 196-card pages and scroll the results viewport to the top on a page change.

Show two labeled quantity controls whenever a player opens a card from the database or the draft on a phone or any device with a coarse pointer, including a touchscreen paired with a mouse. Each has a minus button, live count and plus button. The primary zone is Main Deck or Extra Deck according to the card type. Side Deck has an independent counter. Leave the card open through edits, including after the last removal. Read exact card IDs from the live draft and remove the last matching copy so adding then removing preserves the original order and alternate artwork. Disable removal at zero. New copies use the same destination, validation and append path as mouse shortcuts, including the shared copy limit across zones and aliases. Keep rejected edits visible with the existing message. The between-games side-deck panel retains its separate move action.

## Reading and closing

The compact editor inspector remains mounted during a leftward or downward exit. Dismiss only for a deliberate single-finger gesture. Downward dismissal must start at the top of the body and, when touching a scrollable title, at the top of that title too. A finger reading back to the top cannot continue into a dismissal. Cancel recognition on additional touches or cancellation. Use native vertical scrolling for the text and contain overscroll. Close immediately when motion is disabled in system or application settings, even during an exit. Discard a pending exit when another card replaces the inspector. At 768 CSS pixels and above, reserve the navigation rail and compensate for the lobby scale so that the buttons retain their touch size. The database owns the query and page throughout. Its viewport and the editor stay mounted.

## Verification

Exercise direction, distance and reading boundaries in unit tests. On a phone viewport, swipe over a result, go to page two and back, and check the first card and active page. Compare all draft zones after additions, removals and a rejected fourth copy. Include an Extra Deck monster and a full Side Deck. Read a long effect on the second page, exit down and left, and verify the query, card position and page after each animation. Check desktop shortcuts, touch reordering, pinch zoom and side decking. In iOS Simulator Safari, verify a first visit using only touch to search, edit both zones and change pages. Inspect recordings of both exits.

## Landscape reading

A full-width bottom sheet hides the results and makes two controls dominate a short screen. Dock the touch inspector at the left edge of the editor in landscape. Reserve the lobby rail on wide screens and the navigation header on narrow ones. Keep the right-hand results interactive so a player can compare cards without closing the inspector. Selecting another result replaces the card and starts its text at the top. Rotation uses the same component and draft.

On wide landscape screens, reverse the lobby scale on the fixed wrapper. This keeps text and artwork at the same scale on Safari and leaves the sheet transform available for dismissal. Keep the card name, close action and both quantities visible while the text scrolls. Put the artwork beside the facts and effects. The two groups share a compact strip inside the panel. Each button has a smaller painted face inside a 44 px touch target. Preserve the bottom sheet in portrait, the inline reader between games and mouse-only desktop behavior.

At 844 × 390 and 667 × 375, open a spell and check that the first effect line fits beside the artwork. With Safari controls visible, check a short landscape viewport too. Read a long card, use both counters and tap another visible result. Verify the right-hand grid stays usable, the counts follow the selected card and both dismissal directions still work. Rotate with the panel open and verify the portrait sheet returns.
