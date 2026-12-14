# Capturing the README Showcase

Both READMEs use the same three WebP files and one MP4 between Features and Development. Keep the captions and alt text in each README’s language. The images use relative paths so each branch displays its own screenshots.

## Reproduce the scenes

These captures use the production build of `a8f34d7f`. Run `npm run fields:init`, `npm ci`, `npm run build` and `npm run preview`. Open `/match` in a fresh Chrome profile without signing in. Wait for the card databases, artwork and fonts to load. The screenshots use a device pixel ratio of 3.

| Scene | CSS viewport | Steps |
| --- | --- | --- |
| Duel lobby | 1440 × 960 | Select the bundled Sky Striker Ace deck. Close the picker and move the pointer away from the sidebar. |
| Deck editor | 1360 × 1140 | Open the selected deck, search for `闪刀` with the card name filter enabled and select Sky Striker Ace - Raye. Keep the Main, Extra and Side Decks visible. |
| Chain | 1440 × 810 | Load [replay fixture 2](../tests/e2e/fixtures/replays/2/replay.yrp3d). Pause during the Battle Phase on turn 2 at message 1702 and select Maiden of White. The attack arrow and Chain Link 1 should both be visible. |

Record the same replay from the start of the Battle Phase on turn 2 (message 1664, zero-based). Pause on Maiden of White’s effect, inspect the chain, advance one step and resume at 1.5×. Select Blue-Eyes White Dragon and pause at Main Phase 2 (message 1823). The silent Chrome tab recording includes a pointer and click indicator. Encode it as H.264 at 2880 × 1620 and 30 fps.

## Publish and verify

GitHub serves the raw MP4 as a download. The playback link uses jsDelivr with the full Git commit that added the video so browsers receive `video/mp4`. The download link points directly to the same file on raw.githubusercontent.com to avoid GitHub’s file viewer. When replacing the clip, commit it first, then update both URLs in each README to that commit. These files stay outside the application bundle.

Open both rendered READMEs on the pull request branch. Follow the language links, open each screenshot at full size, play the entire recording, seek through the chain and compare the download with the committed file. Check for missing artwork, loading messages and account details.
