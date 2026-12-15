# The Neos Home Screen icon and wordmark

The saved iPhone shortcut is the primary use case. The old stacked eye and
lettering occupy two small bands of a white square. Both the existing Safari
touch link and the manifest point at `neos-assets/apple-touch-icon.png`.
Changing only the SVGs would leave that shortcut unchanged.

## Shape and placement

Use the whole square for a single symbol. A swept silver crest crosses the
edge of a tilted duel card. The blue brow, gold eye and angular face echo the
profile in the home illustration. A deep blue background fills the opaque
512 × 512 icon. Leave the corners clear for the system mask. The app name
already appears under the icon.

Use the same profile and card in the navigation emblem and beside four
outlined letterforms in the horizontal logo. Keep each SVG self-contained so
it can load as an image or in either README. The emblem provides its own
contrast on the navigation rail, transition shutter, dialog and waiting room.
The rail and shutter no longer need to invert the artwork.

Start and the mobile navigation already load the horizontal logo. Match
currently renders only its translated heading. Pair the logo with that
heading, keeping its accessible name and letting the deck controls wrap
independently. The logo is decorative there. No new interactive target,
font, app state or session handling is needed. The existing manifest, launch
route and install flow stay intact.

## Export

Edit the nested `#emblem` SVG in `neos-assets/neos-logo.svg`. After `npm ci`,
run `node scripts/export-neos-icons.mjs` with local Chrome. It extracts that
symbol as `neos-emblem.svg` and renders it on the Home Screen background as
`apple-touch-icon.png`. Commit all three assets together. The build continues
to copy the files directly.

## Verification

- Check the PNG size and opacity, the manifest and HTML references, and
  independent SVG decoding. Compare the built files to their source assets.
- Install from the built lobby in iPhone Safari, inspect the icon on the
  Home Screen and launch it. Compare fresh installs since existing shortcuts
  can retain a saved image.
- Compare home and match at identical phone and desktop sizes before and
  after. Check the rail, narrow navigation, title and deck controls, including
  the longest supported translation. Open the navigation menu and a lobby
  dialog to check the nearby actions.
