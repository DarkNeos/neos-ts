# Keep the deck search at the player's zoom level

On a portrait phone the deck studio already uses a device-width layout. The keyword input in DeckDatabase inherits the component library's small text size. Mobile Safari can magnify the page when it reveals that field above the keyboard. The document also suppresses pinch gestures, which prevents the player from restoring the original view.

Use 16 CSS pixels for the editable keyword text on touch devices. WebKit can choose a new focus scale even when the player has already magnified the page. For a primary tap on the magnified input, focus the field with the browser's preventScroll option before default mouse focus. If the keyboard then shortens the visible viewport at that scale and covers the focused input, scroll it just far enough into view. Keep native caret placement, text entry, search submission and blur handling. The browser continues to own the visual viewport scale.

Mark the mounted deck studio as permitting native pinch zoom. Use the same marker to allow panning and pinching at the document root and to pass Safari touch-device gesture events through the existing global listeners. Chromium handles touchscreen pinches natively. Physical Ctrl-wheel zoom keeps its existing policy. This follows the displayed editor through client-side navigation and includes its menus and portals. When two fingers move on different cards, the drag backend sees one touch per target. The studio intercepts that movement before the backend can cancel the browser gesture and ends any active drag without dropping the card. Other screens keep their existing gesture policy. The page's viewport metadata and the adaptive board layout stay as configured.

## Verification

Open the portrait editor, note the result-card width and page scale, tap the keyword input, search and dismiss the keyboard. Repeat at a user-selected zoom, then pinch back to the initial size. Exercise the rendered input, search results, native two-finger gestures and the existing single-finger deck drag. Record the browser and distinguish emulated focus and blur from a physical phone's software keyboard.

WebKit documents the allowed pinch and pan gestures for [touch-action: manipulation](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/). Its iOS implementations of [focus scaling](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm) and [focused-element reveal](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm) describe the font-size target and preventScroll handling.

## Deck library search

The search under My Decks filters the local and cloud deck list and remembers the query for each account. During Chinese input, the keyboard repeatedly replaces a marked range before committing a candidate. Keep the editable value in sync with each native edit so React does not restore an older value and break that range. Preserve ordinary typing, clearing and account-specific query restoration. Use the same touch font size and magnified-field focus behavior as the card keyword input.

Verify a Pinyin sequence and candidate selection on the visible deck library field. Check the resulting query, filtered decks, clearing, English input and the scale when the keyboard appears, including after a native pinch.
