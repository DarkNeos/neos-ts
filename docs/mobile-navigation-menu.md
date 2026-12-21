# Mobile lobby navigation

Layout supplies the same RailGlyph SVGs to the desktop rail and the touch
Dropdown. Only the rail wrapper sizes them. Inside the popup's flex rows,
a viewBox alone lets the icons consume the label space and make the menu
taller than a short viewport on first open.

Give each popup SVG a fixed square flex slot and keep the route labels on
one line. Scope both rules to Layout's menu so desktop sizing and other
dropdowns stay unchanged. Layout still owns route availability and React
Router navigation. Guests retain the disabled Match and Deck Building items.

On first open in Chinese at 390 × 844 and 844 × 390, check icon bounds,
single-line text and visibility without scrolling. Use the lobby login
fixture to tap each route, including Match from the lobby itself. Check
Safari in the simulator and retain the existing tablet and Portuguese cases.
