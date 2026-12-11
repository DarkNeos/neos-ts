# Open the Neos lobby from the iPhone Home Screen

Open the duel lobby (`/match`) in Safari, tap Share, then **Add to Home Screen**. On versions that show **Open as Web App**, leave it enabled and tap **Add**. Tap the Neos icon on the Home Screen to return to the saved lobby. iOS keeps its system status area and gives the lobby the space normally occupied by Safari's controls.

The web app manifest starts Neos at `/match` in standalone mode. Its scope covers the entire player origin, including `/waitroom` and `/duel`. Vite adds the manifest link after rewriting asset URLs so the manifest loads from the player origin even when the production build serves JavaScript from the CDN. The manifest reuses the existing 512-pixel touch icon. The HTML also retains Apple's standalone metadata for older installations.

To verify a release, add the built lobby to the Home Screen in iPhone Safari and launch the new icon. Sign in if needed and enter an ongoing match from the MC spectator list. Keep the phone in the same orientation and check that both the lobby and the live board fill the space normally occupied by Safari's toolbar. In both the ordinary and CDN builds, check that the manifest is served as JSON on the player origin and that its icon loads.
