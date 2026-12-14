# Keep the deck search at the player's zoom level

On a portrait phone the deck studio already uses a device-width layout. The keyword input in DeckDatabase inherits the component library's small text size. Mobile Safari can magnify the page when it reveals that field above the keyboard. The document also suppresses pinch gestures, which prevents the player from restoring the original view.

Use 16 CSS pixels for the editable keyword text on touch devices. WebKit can choose a new focus scale even when the player has already magnified the page. For a primary tap on the magnified input, focus the field with the browser's preventScroll option before default mouse focus. Keep native caret placement, text entry, search submission and blur handling. The browser continues to own the visual viewport scale.

Mark the mounted deck studio as permitting native pinch zoom. Use the same marker to allow panning and pinching at the document root and to pass Safari gesture events and Chromium pinch-wheel events through the existing global listeners. This follows the displayed editor through client-side navigation and includes its menus and portals. Other screens keep their existing gesture policy. The page's viewport metadata and the adaptive board layout stay as configured.

## Verification

Open the portrait editor, note the result-card width and page scale, tap the keyword input, search and dismiss the keyboard. Repeat at a user-selected zoom, then pinch back to the initial size. Exercise the rendered input, search results, native two-finger gestures and the existing single-finger deck drag. Record the browser and distinguish emulated focus and blur from a physical phone's software keyboard.

WebKit documents the allowed pinch and pan gestures for [touch-action: manipulation](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/). Its iOS implementations of [focus scaling](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm) and [focused-element reveal](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm) describe the font-size target and preventScroll handling.
