# Open the Neos lobby from the iPhone Home Screen

Open the duel lobby (`/match`) in Safari, tap Share, then **Add to Home Screen**. On versions that show **Open as Web App**, leave it enabled and tap **Add**. Tap the Neos icon on the Home Screen to return to the saved lobby. iOS keeps its system status area and gives the lobby the space normally occupied by Safari's controls.

The HTML entry point declares Apple's standalone capability, the suggested Home Screen name and a square PNG touch icon derived from the existing Neos emblem. Safari saves the page the player adds. This keeps the lobby URL on the player's current Neos origin, including when a production build serves its bundled assets from the CDN. The React router and existing account and network requirements apply on launch.

To verify a release, visit the built lobby in iPhone Safari with its toolbar visible. Add it from the share sheet, check the icon and name, and launch it from the Home Screen. Keep the same orientation and compare the visible lobby and its height in both modes. Check the touch icon URL in both the ordinary build and the CDN build.
