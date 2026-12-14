# Capturing the README Showcase

Each Showcase contains a GitHub video player and three screenshots. Both READMEs share the recording. Capture the screenshots in the language of each README and use localized alt text. Keep captions and playback instructions out of the Showcase.

## Reproduce the scenes

Use the production build of `a8f34d7f`. Run `npm run fields:init`, `npm ci`, `npm run build` and `npm run preview`. Open `/match` in a fresh Chrome profile without signing in. Choose English or Simplified Chinese in the client and wait for the card database, artwork and fonts to load. Use a device pixel ratio of 3 and save each screenshot as WebP. Add `-en` to the English filenames.

| Scene | CSS viewport | Steps |
| --- | --- | --- |
| Duel lobby | 1440 × 960 | Select the bundled Sky Striker Ace deck and close the picker. |
| Deck editor | 1512 × 1360 (English), 1360 × 1140 (Chinese) | Open the selected deck. Search for `Sky Striker` or `闪刀` with the card name filter enabled. Select Sky Striker Ace - Raye and keep the Main, Extra and Side Decks visible. |
| Chain | 1654 × 810 (English), 1440 × 810 (Chinese) | Load [replay fixture 2](../tests/e2e/fixtures/replays/2/replay.yrp3d). Pause during the Battle Phase on turn 2 at message 1702. In English, select Blue-Eyes White Dragon and capture the card details and field (1276 × 610 at x=0, y=100). In Chinese, select Maiden of White and capture the full window. |

Record the same replay in Chinese from the start of the Battle Phase on turn 2 (message 1664, zero-based). Pause on Maiden of White’s effect, inspect the chain, advance one step and resume at 1.5×. Select Blue-Eyes White Dragon and pause at Main Phase 2 (message 1823). The silent Chrome tab recording includes a pointer and click indicator. Encode it as H.264 at 2880 × 1620 and 30 fps.

## Publish and verify

Attach the MP4 to the pull request. Paste the resulting GitHub user attachment URL on its own line with blank lines on both sides in each README. Follow it with the three relative image paths in the same order in both languages.

Open both rendered READMEs on the pull request branch. Play the video on each page through to the end and seek back to the chain. Follow the language links and open the screenshots at full size to check the interface language, artwork and account privacy.
